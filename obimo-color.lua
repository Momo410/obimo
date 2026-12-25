--[[
    Obimo Clean for OBS Studio  -  camera clean-up filter
    ------------------------------------------------------------------
    Adds the "Obimo Clean" filter: noise reduction (Denoise, Smooth,
    colour speckle) plus light and colour (brightness, shadows, contrast,
    saturation, warmth). The Studio panel's Camera tab controls it.

    Why this is its own script (v3.6): OBS runs every Lua filter of one
    script under one lock. The Obimo filter draws its helper
    scene while holding that lock; if this filter lived in the same
    script, OBS asking the camera's size from another thread (the dock
    moving the camera, or a drag in the preview) waited for the lock
    while the drawing thread waited for that scene: OBS froze. A
    separate script has a separate lock, so that cycle cannot happen.
--]]

obs = obslua

local VERSION = "6.9.3"

local function clamp(v, lo, hi)
    if v < lo then return lo end
    if v > hi then return hi end
    return v
end

----------------------------------------------------------------------
-- Obimo Clean: noise reduction + light & colour, put on the camera
-- source itself (so every scene gets the cleaned picture).
--   Denoise: blends each frame with the previous cleaned frame where
--            nothing moved (sensor grain flickers, faces don't), so the
--            flicker averages out; moving parts stay sharp.
--   Smooth:  edge-aware blur inside each frame (keeps edges, softens grain).
--   Colour:  with Denoise on, colour speckle is averaged over a wider area
--            (brightness detail untouched), since eyes barely see fine colour.
--   Then brightness, shadows (lifts dark areas such as the face without
--   blowing out the wall), contrast, saturation, warmth.
-- All zero = the filter does nothing and costs nothing.
----------------------------------------------------------------------

local CLEAN_ID = "obimo_color_filter"

local CLEAN_EFFECT = [[
uniform float4x4 ViewProj;
uniform texture2d image;
uniform texture2d prev_tex;
uniform float2 texel;
uniform float has_prev;
uniform float t_amount;
uniform float t_thresh;
uniform float s_amount;
uniform float s_sigma;
uniform float c_amount;
uniform float exposure;
uniform float shadows;
uniform float contrast;
uniform float saturation;
uniform float warmth;

sampler_state pointSampler { Filter = Point; AddressU = Clamp; AddressV = Clamp; };
sampler_state linearSampler { Filter = Linear; AddressU = Clamp; AddressV = Clamp; };

struct VertData {
    float4 pos : POSITION;
    float2 uv  : TEXCOORD0;
};

VertData VSDefault(VertData v_in)
{
    VertData v_out;
    v_out.pos = mul(float4(v_in.pos.xyz, 1.0), ViewProj);
    v_out.uv  = v_in.uv;
    return v_out;
}

float luma(float3 c)
{
    return dot(c, float3(0.2126, 0.7152, 0.0722));
}

float4 wtap(float3 n, float3 c)
{
    float3 d = n - c;
    float w = exp(-dot(d, d) / s_sigma);
    return float4(n * w, w);
}

// colour of a neighbour, weighted by how close its brightness is to ours
float3 ctap(float3 n, float yc)
{
    float yn = luma(n);
    float dy = yn - yc;
    float w = exp(-dy * dy / 0.004);
    return float3((n.b - yn) * w, (n.r - yn) * w, w);
}

float4 PSDenoise(VertData v_in) : TARGET{
    float2 uv = v_in.uv;
    float4 src = image.Sample(pointSampler, uv);
    float3 c = src.rgb;

    // 8 bilinear taps 1.5 px away: each one is the average of 2-4 pixels
    float2 o = texel * 1.5;
    float3 a1 = image.Sample(linearSampler, uv + float2( o.x,  o.y)).rgb;
    float3 a2 = image.Sample(linearSampler, uv + float2(-o.x,  o.y)).rgb;
    float3 a3 = image.Sample(linearSampler, uv + float2( o.x, -o.y)).rgb;
    float3 a4 = image.Sample(linearSampler, uv + float2(-o.x, -o.y)).rgb;
    float3 b1 = image.Sample(linearSampler, uv + float2( o.x, 0.0)).rgb;
    float3 b2 = image.Sample(linearSampler, uv + float2(-o.x, 0.0)).rgb;
    float3 b3 = image.Sample(linearSampler, uv + float2(0.0,  o.y)).rgb;
    float3 b4 = image.Sample(linearSampler, uv + float2(0.0, -o.y)).rgb;

    // spatial, edge-aware
    float4 acc = float4(c, 1.0);
    acc += wtap(a1, c); acc += wtap(a2, c); acc += wtap(a3, c); acc += wtap(a4, c);
    acc += wtap(b1, c); acc += wtap(b2, c); acc += wtap(b3, c); acc += wtap(b4, c);
    float3 sp = lerp(c, acc.rgb / acc.a, s_amount);

    // temporal: compare a 16-pixel neighbourhood with the previous frame
    float3 p  = prev_tex.Sample(pointSampler, uv).rgb;
    float3 pa = (prev_tex.Sample(linearSampler, uv + float2( o.x,  o.y)).rgb
               + prev_tex.Sample(linearSampler, uv + float2(-o.x,  o.y)).rgb
               + prev_tex.Sample(linearSampler, uv + float2( o.x, -o.y)).rgb
               + prev_tex.Sample(linearSampler, uv + float2(-o.x, -o.y)).rgb) * 0.25;
    float3 ca = (a1 + a2 + a3 + a4) * 0.25;
    float d  = length(ca - pa) * 0.57735;
    float m  = saturate(d / t_thresh);
    float w  = t_amount * (1.0 - m * m * (3.0 - 2.0 * m));
    float dp = length(c - p) * 0.57735;
    w *= saturate(2.0 - dp / (t_thresh * 4.0));
    float3 outc = lerp(sp, p, w * has_prev);

    // colour speckle: average the colour (not the brightness) over a wider
    // area, skipping across edges, so blotchy red/green/purple dots fade
    // while the picture stays sharp
    {   // always run (no branch around texture reads); c_amount 0 = no change
        float2 q = texel * 3.5;
        float yc = luma(c);
        float3 acc2 = float3(c.b - yc, c.r - yc, 1.0);
        acc2 += ctap(a1, yc); acc2 += ctap(a2, yc); acc2 += ctap(a3, yc); acc2 += ctap(a4, yc);
        acc2 += ctap(b1, yc); acc2 += ctap(b2, yc); acc2 += ctap(b3, yc); acc2 += ctap(b4, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2( q.x,  q.y)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2(-q.x,  q.y)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2( q.x, -q.y)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2(-q.x, -q.y)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2( q.x, 0.0)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2(-q.x, 0.0)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2(0.0,  q.y)).rgb, yc);
        acc2 += ctap(image.Sample(linearSampler, uv + float2(0.0, -q.y)).rgb, yc);
        float2 cs = acc2.xy / acc2.z;
        float yo = luma(outc);
        float2 co = lerp(float2(outc.b - yo, outc.r - yo), cs, c_amount);
        float r = yo + co.y;
        float b = yo + co.x;
        float g = (yo - 0.2126 * r - 0.0722 * b) / 0.7152;
        outc = float3(r, g, b);
    }

    return float4(outc, src.a);
}

float4 PSGrade(VertData v_in) : TARGET
{
    float4 s = image.Sample(linearSampler, v_in.uv);
    float3 c = s.rgb * exposure;
    float l = luma(c);
    float boost = shadows * 2.6 * l * (1.0 - l) * (1.0 - l);
    c *= (l + boost) / max(l, 0.0005);
    c = (c - 0.5) * (1.0 + contrast) + 0.5;
    float l2 = luma(c);
    c = lerp(float3(l2, l2, l2), c, saturation);
    c *= float3(1.0 + 0.08 * warmth, 1.0 + 0.01 * warmth, 1.0 - 0.08 * warmth);
    return float4(saturate(c), s.a);
}

technique Denoise
{
    pass
    {
        vertex_shader = VSDefault(v_in);
        pixel_shader  = PSDenoise(v_in);
    }
}

technique Grade
{
    pass
    {
        vertex_shader = VSDefault(v_in);
        pixel_shader  = PSGrade(v_in);
    }
}
]]

local CLEAN_PARAMS = { "image", "prev_tex", "texel", "has_prev", "t_amount", "t_thresh", "s_amount", "s_sigma", "c_amount",
                       "exposure", "shadows", "contrast", "saturation", "warmth" }
local CLEAN_KEYS = { "denoise", "smooth", "brightness", "shadows", "contrast", "saturation", "warmth" }

local g_clean = nil
local g_cp = nil
local g_clean_failed = false
local g_trash = {}   -- textures of removed filters, freed on the next render (graphics thread)

local function ensure_clean_effect()
    if g_clean ~= nil or g_clean_failed then return g_clean end
    g_clean = obs.gs_effect_create(CLEAN_EFFECT, "obimo_color_effect", nil)
    if g_clean == nil then
        g_clean_failed = true
        obs.script_log(obs.LOG_ERROR, "[Obimo] Could not compile the clean-up shader.")
        return nil
    end
    g_cp = {}
    for _, name in ipairs(CLEAN_PARAMS) do
        g_cp[name] = obs.gs_effect_get_param_by_name(g_clean, name)
    end
    return g_clean
end

local function empty_trash()
    for i = #g_trash, 1, -1 do
        obs.gs_texrender_destroy(g_trash[i])
        g_trash[i] = nil
    end
end

local clean_filter = {}
clean_filter.id = CLEAN_ID
clean_filter.type = obs.OBS_SOURCE_TYPE_FILTER
clean_filter.output_flags = obs.OBS_SOURCE_VIDEO

clean_filter.get_name = function()
    return "Obimo Clean"
end

local function clean_update(data, settings)
    local v = {}
    for _, k in ipairs(CLEAN_KEYS) do v[k] = obs.obs_data_get_double(settings, k) end
    local dn = clamp(v.denoise, 0, 100) / 100
    local sm = clamp(v.smooth, 0, 100) / 100
    data.t_amount   = 0.85 * dn
    data.t_thresh   = 0.03 + 0.05 * dn
    data.s_amount   = sm
    -- colour speckle clean-up rides on Denoise (full strength from Denoise 60)
    data.c_amount   = math.min(1.0, dn / 0.6)
    local sigma     = 0.03 + 0.07 * sm
    data.s_sigma    = 6.0 * sigma * sigma
    data.exposure   = 2.0 ^ (clamp(v.brightness, -100, 100) / 100)
    data.shadows    = clamp(v.shadows, 0, 100) / 100
    data.contrast   = clamp(v.contrast, -50, 50) / 100
    data.saturation = 1.0 + clamp(v.saturation, -100, 100) / 100
    data.warmth     = clamp(v.warmth, -100, 100) / 100
    data.neutral = true
    for _, k in ipairs(CLEAN_KEYS) do
        if math.abs(v[k]) > 0.001 then data.neutral = false end
    end
end

clean_filter.create = function(settings, source)
    local data = { source = source, tick = 0, done = -10, w = 0, h = 0,
                   cur = nil, prev = nil, has_prev = false, vec = obs.vec2(), clear = obs.vec4() }
    obs.vec4_set(data.clear, 0, 0, 0, 0)
    clean_update(data, settings)
    return data
end

clean_filter.destroy = function(data)
    if data.cur ~= nil then table.insert(g_trash, data.cur) end
    if data.prev ~= nil then table.insert(g_trash, data.prev) end
    data.cur, data.prev = nil, nil
end

clean_filter.update = function(data, settings)
    clean_update(data, settings)
end

clean_filter.get_defaults = function(settings)
    for _, k in ipairs(CLEAN_KEYS) do obs.obs_data_set_default_double(settings, k, 0) end
end

clean_filter.get_properties = function(data)
    local props = obs.obs_properties_create()
    obs.obs_properties_add_text(props, "tip",
        "Tip: Obimo (Camera tab) has presets and a Reset button.", obs.OBS_TEXT_INFO)
    obs.obs_properties_add_float_slider(props, "denoise", "Denoise (grain)", 0, 100, 1)
    obs.obs_properties_add_float_slider(props, "smooth", "Smooth", 0, 100, 1)
    obs.obs_properties_add_float_slider(props, "brightness", "Brightness", -100, 100, 1)
    obs.obs_properties_add_float_slider(props, "shadows", "Shadows (lift dark areas)", 0, 100, 1)
    obs.obs_properties_add_float_slider(props, "contrast", "Contrast", -50, 50, 1)
    obs.obs_properties_add_float_slider(props, "saturation", "Saturation", -100, 100, 1)
    obs.obs_properties_add_float_slider(props, "warmth", "Warmth", -100, 100, 1)
    return props
end

-- Lua filters must report their size (OBS treats a missing answer as 0x0)
local function clean_size(data)
    local t = obs.obs_filter_get_target(data.source)
    if t == nil then return 0, 0 end
    return obs.obs_source_get_base_width(t), obs.obs_source_get_base_height(t)
end
clean_filter.get_width = function(data)
    local w, _ = clean_size(data)
    return w
end
clean_filter.get_height = function(data)
    local _, h = clean_size(data)
    return h
end

clean_filter.video_tick = function(data, seconds)
    data.tick = data.tick + 1
end

clean_filter.video_render = function(data, effect)
    if data.neutral then
        obs.obs_source_skip_video_filter(data.source)
        return
    end
    local fx = ensure_clean_effect()
    local target = obs.obs_filter_get_target(data.source)
    local w, h = 0, 0
    if target ~= nil then
        w = obs.obs_source_get_base_width(target)
        h = obs.obs_source_get_base_height(target)
    end
    if fx == nil or w <= 0 or h <= 0 then
        obs.obs_source_skip_video_filter(data.source)
        return
    end
    empty_trash()

    if data.cur == nil or data.w ~= w or data.h ~= h then
        if data.cur ~= nil then obs.gs_texrender_destroy(data.cur) end
        if data.prev ~= nil then obs.gs_texrender_destroy(data.prev) end
        data.cur = obs.gs_texrender_create(obs.GS_RGBA16F, obs.GS_ZS_NONE)
        data.prev = obs.gs_texrender_create(obs.GS_RGBA16F, obs.GS_ZS_NONE)
        data.w, data.h, data.has_prev = w, h, false
    end

    local p, v = g_cp, data.vec

    -- once per video frame: clean the new camera frame (a source shown in
    -- several scenes is drawn several times, but cleaned only once)
    if data.tick ~= data.done then
        if data.tick - data.done > 3 then data.has_prev = false end
        data.done = data.tick
        local rendered = false
        obs.gs_texrender_reset(data.cur)
        if obs.gs_texrender_begin(data.cur, w, h) then
            obs.gs_ortho(0, w, 0, h, -100, 100)
            obs.gs_clear(obs.GS_CLEAR_COLOR, data.clear, 0, 0)
            obs.gs_blend_state_push()
            obs.gs_blend_function(obs.GS_BLEND_ONE, obs.GS_BLEND_ZERO)
            if obs.obs_source_process_filter_begin(data.source, obs.GS_RGBA, obs.OBS_NO_DIRECT_RENDERING) then
                if data.has_prev then
                    obs.gs_effect_set_texture(p.prev_tex, obs.gs_texrender_get_texture(data.prev))
                    obs.gs_effect_set_float(p.has_prev, 1.0)
                else
                    obs.gs_effect_set_texture(p.prev_tex, nil)
                    obs.gs_effect_set_float(p.has_prev, 0.0)
                end
                obs.vec2_set(v, 1.0 / w, 1.0 / h); obs.gs_effect_set_vec2(p.texel, v)
                obs.gs_effect_set_float(p.t_amount, data.t_amount)
                obs.gs_effect_set_float(p.t_thresh, data.t_thresh)
                obs.gs_effect_set_float(p.s_amount, data.s_amount)
                obs.gs_effect_set_float(p.s_sigma, data.s_sigma)
                obs.gs_effect_set_float(p.c_amount, data.c_amount)
                obs.obs_source_process_filter_tech_end(data.source, fx, w, h, "Denoise")
                rendered = true
            end
            obs.gs_blend_state_pop()
            obs.gs_texrender_end(data.cur)
        end
        if rendered then
            data.cur, data.prev = data.prev, data.cur
            data.has_prev = true
        end
    end

    if not data.has_prev then
        obs.obs_source_skip_video_filter(data.source)
        return
    end

    local tex = obs.gs_texrender_get_texture(data.prev)
    obs.gs_effect_set_texture(p.image, tex)
    obs.gs_effect_set_float(p.exposure, data.exposure)
    obs.gs_effect_set_float(p.shadows, data.shadows)
    obs.gs_effect_set_float(p.contrast, data.contrast)
    obs.gs_effect_set_float(p.saturation, data.saturation)
    obs.gs_effect_set_float(p.warmth, data.warmth)
    while obs.gs_effect_loop(fx, "Grade") do
        obs.gs_draw_sprite(tex, 0, w, h)
    end
end

----------------------------------------------------------------------
-- Script entry points
----------------------------------------------------------------------

function script_description()
    return [[
<h2>Obimo Clean v]] .. VERSION .. [[</h2>
<p>Adds the <b>Obimo Clean</b> filter (noise reduction, light and colour for the camera).
Control it in Obimo, on the <b>Camera</b> tab. Load it next to <b>obimo.lua</b>.</p>
]]
end

function script_load(settings)
    obs.obs_register_source(clean_filter)
end

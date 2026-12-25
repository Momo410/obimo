"""Runs obimo.lua's real per-frame code in OBS's own Lua engine, without starting OBS.

Two copies of the filter get the same settings, mouse and frame times. One works normally,
the other is told every frame that everything changed. Both must draw the same picture, and
the normal one must do no work while nothing moves.

    python tools/check-filter.py [other-obimo.lua to compare with]
"""
import ctypes, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OBS = Path(os.environ.get('OBS_DIR', r'C:\Program Files\obs-studio')) / 'bin/64bit/lua51.dll'

HARNESS = r'''
local new_path, old_path = ...
-- A stand-in for OBS: settings are plain tables, drawing calls only record what they were given.
local function load_filter(path)
  local reg, drawn = nil, nil
  local size = { 3840, 2160 }
  local obs = setmetatable({}, { __index = function(_, k)
    if k:match('^[A-Z]') then return k end
    return function() return 1 end
  end })
  local function get(s, k) local v = s[k]; if v == nil then v = s.__d and s.__d[k] end; return v end
  obs.obs_data_get_string = function(s, k) return get(s, k) or '' end
  obs.obs_data_get_double = function(s, k) return get(s, k) or 0 end
  obs.obs_data_get_int = obs.obs_data_get_double
  obs.obs_data_get_bool = function(s, k) return get(s, k) or false end
  obs.obs_data_has_user_value = function(s, k) return s[k] ~= nil end
  for _, t in ipairs { 'string', 'double', 'int', 'bool' } do
    obs['obs_data_set_default_' .. t] = function(s, k, v) s[k] = v end
    obs['obs_data_set_' .. t] = function(s, k, v) s[k] = v end
  end
  for n = 2, 4 do
    obs['vec' .. n] = function() return {} end
    obs['vec' .. n .. '_set'] = function(v, ...) for i = 1, n do v[i] = select(i, ...) end end
    obs['gs_effect_set_vec' .. n] = function(p, v) for i = 1, n do drawn[p .. i] = v[i] end end
  end
  obs.gs_effect_set_float = function(p, v) drawn[p] = v end
  obs.gs_effect_set_texture = function() end
  obs.gs_effect_get_param_by_name = function(_, n) return n end
  obs.gs_effect_create = function() return 1 end
  obs.obs_source_process_filter_begin = function() return true end
  obs.obs_source_get_base_width = function() return size[1] end
  obs.obs_source_get_base_height = function() return size[2] end
  obs.obs_register_source = function(f) reg = f end
  local env = setmetatable({ obslua = obs, script_path = function() return './' end }, { __index = _G })
  env.os = setmetatable({ getenv = function() return nil end }, { __index = os })   -- never writes the connection file
  local chunk = assert(loadfile(path)); setfenv(chunk, env); chunk(); env.script_load({})

  -- reach the filter's local functions: a fake mouse, and a counter on the geometry
  local mouse, count = { 0, 0, false }, 0
  local function swap(fn, name, make, seen)
    seen = seen or {}; if seen[fn] then return false end; seen[fn] = true
    for i = 1, 60 do
      local n, v = debug.getupvalue(fn, i)
      if not n then break end
      if n == name then debug.setupvalue(fn, i, make(v)); return true end
      if type(v) == 'function' and swap(v, name, make, seen) then return true end
    end
    return false
  end
  assert(swap(reg.video_tick, 'mouse_read', function() return function() return mouse[1], mouse[2], mouse[3] end end))
  assert(swap(reg.video_tick, 'compute', function(v) return function(...) count = count + 1; return v(...) end end))
  local defaults = {}; reg.get_defaults(defaults)
  local it = { settings = { __d = defaults }, size = size, mouse = mouse }
  it.data = reg.create(it.settings, 1)
  function it.set(t) for k, v in pairs(t) do it.settings[k] = v end; reg.update(it.data, it.settings) end
  function it.frame(dt, always)
    if always then it.data.dirty = true; it.data.W = -1 end     -- a changed size alone also forces it
    reg.video_tick(it.data, dt); drawn = {}; reg.video_render(it.data, 1)
    return drawn
  end
  function it.count() local n = count; count = 0; return n end
  return it
end

local a, b = load_filter(new_path), load_filter(old_path)
local frames, worst = 0, 0
local function same(dt)
  local x, y = a.frame(dt), b.frame(dt, true)
  frames = frames + 1
  for k, v in pairs(y) do
    local d = math.abs((x[k] or 1e9) - v)
    if d > worst then worst = d end
    if d > 0.25 then error(('frame %d: %s is %s, expected %s'):format(frames, k, tostring(x[k]), tostring(v))) end
  end
  for k in pairs(x) do if y[k] == nil then error('extra ' .. k) end end
end
local function both(t) a.set(t); b.set(t) end
local function mouse(x, y, down) for _, i in ipairs { a, b } do i.mouse[1], i.mouse[2], i.mouse[3] = x, y, down or false end end
local function run(n, dt) for _ = 1, n do same(dt or 1 / 60) end end

local base = { x = 200, y = 100, w = 1600, h = 900, qw = 1600, mon_w = 1920, mon_h = 1080, anim = true, spring_k = 400, spring_d = 50 }
both(base); run(150)     -- the opening glide lands after about 1.2 seconds
a.count(); run(300)
local idle = a.count()
assert(idle == 0, 'still picture recalculated ' .. idle .. ' of 300 frames')

both { x = 900, y = 500, w = 800, h = 450, qw = 760, persp = .1 }; run(20)
both { x = 100 }; run(200); a.count(); run(60); assert(a.count() == 0, 'glide never settles')
both { show = false }; run(90); both { show = true }; run(90)
both { anim = false, x = 333 }; run(3); both { anim = true }
for _, s in ipairs { { border = 'solid-left' }, { border = 'snake' }, { border = 'glass', b_pos = 'middle' }, { border = 'none' }, { shadow = 'deep', shadow_d = 2 },
    { zoom = 1.5, pan_x = .4 }, { zoom = 1, pan_x = 0 }, { fit = 'stretch' }, { fit = 'cover' }, { exposure = 1.3 } } do both(s); run(5) end
a.size[1], a.size[2] = 1920, 1080; b.size[1], b.size[2] = 1920, 1080; run(30)     -- canvas changed size

-- the moving light keeps running without recalculating the frame
both { border = 'snake' }; run(2); a.count()
local p1 = a.frame(1 / 60).snake_phase; b.frame(1 / 60, true)
local p2 = a.frame(1 / 60).snake_phase; b.frame(1 / 60, true)
assert(p1 ~= p2 and a.count() == 0, 'snake light stopped or recalculates')
both { border = 'none' }

-- click rings, cursor follow and custom pointers
both { rings = true, ring_size = 1 }; mouse(400, 300); run(5)
mouse(400, 300, true); same(1 / 60)
assert(a.frame(1 / 60).ring4 > 0, 'no click ring'); b.frame(1 / 60, true)
mouse(400, 300); run(60)
assert(a.frame(1 / 60).ring4 == 0, 'ring stays on screen'); b.frame(1 / 60, true)
a.count(); run(60); assert(a.count() == 0, 'recalculates after the ring')
both { follow = 'always', follow_zoom = 1.8, follow_speed = 1 }
for i = 1, 200 do mouse(300 + i * 6, 200 + i * 3); same(1 / 60) end
run(400); a.count(); run(60); assert(a.count() == 0, 'follow never settles')
both { follow = 'clicks', follow_hold = 1 }; run(200); mouse(1500, 900, true); same(1 / 60); mouse(1500, 900); run(300)
both { follow = 'off', pointer = 2, trail = .5 }; for i = 1, 60 do mouse(1500 - i * 9, 700); same(1 / 60) end; run(200)

-- a long random session with uneven frame times
math.randomseed(7)
for i = 1, 6000 do
  if math.random() < .03 then both { x = math.random(0, 900), y = math.random(0, 500), w = math.random(300, 1700), h = math.random(200, 950), qw = math.random(250, 1600), persp = math.random() - .5 } end
  if math.random() < .01 then both { follow = ({ 'off', 'always', 'clicks' })[math.random(3)] } end
  if math.random() < .3 then mouse(math.random(-100, 2000), math.random(-100, 1200), math.random() < .2) end
  same(({ 1 / 60, 1 / 30, 1 / 144, .25 })[math.random(4)])
end

return ('%d frames identical (largest difference %.4f), still picture does no geometry work'):format(frames, worst)
'''


def main():
    if not OBS.exists():
        sys.exit(f'OBS Lua engine not found at {OBS}. Set OBS_DIR to the OBS folder.')
    lua = ctypes.CDLL(str(OBS))
    lua.luaL_newstate.restype = ctypes.c_void_p
    lua.lua_tolstring.restype = ctypes.c_char_p
    for name, args in {'luaL_openlibs': [ctypes.c_void_p], 'luaL_loadstring': [ctypes.c_void_p, ctypes.c_char_p],
                       'lua_pushstring': [ctypes.c_void_p, ctypes.c_char_p], 'lua_close': [ctypes.c_void_p],
                       'lua_pcall': [ctypes.c_void_p] + [ctypes.c_int] * 3,
                       'lua_tolstring': [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]}.items():
        getattr(lua, name).argtypes = args
    new = ROOT / 'obimo.lua'
    old = Path(sys.argv[1]) if len(sys.argv) > 1 else new
    state = lua.luaL_newstate()
    lua.luaL_openlibs(state)
    failed = lua.luaL_loadstring(state, HARNESS.encode())
    if not failed:
        for path in (new, old):
            lua.lua_pushstring(state, str(path).encode('mbcs'))
        failed = lua.lua_pcall(state, 2, 1, 0)
    print((lua.lua_tolstring(state, -1, None) or b'no message').decode(errors='replace'))
    lua.lua_close(state)
    sys.exit(1 if failed else 0)


main()

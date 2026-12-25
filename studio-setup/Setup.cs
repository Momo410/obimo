// SPDX-License-Identifier: GPL-2.0-or-later
using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.IO.Compression;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Map = System.Collections.Generic.Dictionary<string,object>;
[assembly: AssemblyTitle("Obimo Setup")]
[assembly: AssemblyProduct("Obimo")]
[assembly: AssemblyDescription("Puts Obimo into OBS Studio")]
[assembly: AssemblyCompany("Momo")]
[assembly: AssemblyCopyright("Copyright 2026 Momo. GPL 2.0 or later.")]
[assembly: AssemblyVersion("6.9.3.0")]

partial class Setup : Form {
 const string NameOfDock="Obimo", Id="5d28d5d3ff3f4488a0a31373b87df5ec";
 static string cfg=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"obs-studio");
 static string Scenes {get{return Path.Combine(cfg,@"basic\scenes");}}
 static string Inside(string name){return Path.Combine(cfg,"plugin_config",name);}
 // Up to 6.9.0 the folder, three files and two filters were called EasyCam. rename() and modern() bring them over; nothing else here knows the old names.
 const string New="obimo",Old="easycam-studio-v5";
 static readonly string[][] Files={new[]{"easycam-studio-v5.html","obimo.html"},new[]{"loom.lua","obimo.lua"},new[]{"easycam-clean.lua","obimo-color.lua"}};
 static bool fromOld {get{return !File.Exists(Path.Combine(Inside(New),"installed.txt"))&&File.Exists(Path.Combine(Inside(Old),"installed.txt"));}}
 static string Folder {get{return Inside(fromOld?Old:New);}}
 static string Marker {get{return Path.Combine(Folder,"installed.txt");}}
 static string Ini {get{return Path.Combine(cfg,"user.ini");}}
 static string Socket {get{return Path.Combine(cfg,@"plugin_config\obs-websocket\config.json");}}
 static string Switched {get{return Path.Combine(Folder,"websocket-on.txt");}} // only there when this setup turned the server on
 const int TestedObs=33, OldestObs=31; // user.ini, where OBS keeps its docks, arrived in 31.
 static string Obs=findObs();
 // The OBS installer records its folder, so a copy on another drive is found too.
 static string findObs(){
    const string exe=@"bin\64bit\obs64.exe";
    foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})
      try{
        using(var root=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,view))
        using(var key=root.OpenSubKey(@"SOFTWARE\OBS Studio")){
          string folder=key==null?null:key.GetValue("") as string;
          if(!String.IsNullOrWhiteSpace(folder)&&File.Exists(Path.Combine(folder,exe)))return Path.Combine(folder,exe);
        }
      }catch(Exception){}
    return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"obs-studio",exe);
 }
 // Scenes where Studio is switched on. Their own sources stay hidden until the dock switches it off.
 static List<string> studioOn(string data){
    var scenes=new List<string>();
    var root=js.Deserialize<Map>(data.TrimStart('\ufeff'));
    if(!root.ContainsKey("sources"))return scenes;
    foreach(var source in ((System.Collections.IEnumerable)root["sources"]).OfType<Map>()){
      if(!source.ContainsKey("settings")||!source.ContainsKey("name")||!source.ContainsKey("id")||(source["id"] as string)!="scene")continue;
      var settings=source["settings"] as Map;
      if(settings==null||!settings.ContainsKey("items")||!(settings["items"] is System.Collections.IEnumerable))continue;
      foreach(var item in ((System.Collections.IEnumerable)settings["items"]).OfType<Map>())
        if(item.ContainsKey("name")&&(item["name"] as string)=="Studio: Layout"&&item.ContainsKey("visible")&&true.Equals(item["visible"])){scenes.Add((string)source["name"]);break;}
    }
    return scenes;
 }
 static JavaScriptSerializer js=new JavaScriptSerializer(){MaxJsonLength=67108864,RecursionLimit=256};
 static UTF8Encoding utf=new UTF8Encoding(false,true);
 static string read(string file){return utf.GetString(File.ReadAllBytes(file));}
 static string slash(string s){return s.Replace('\\','/');}
 static string iniField(string data,string key){return Regex.Match(data,"(?m)^"+key+"=([^\\r\\n]*)").Groups[1].Value;}
 static string Json(object data){return js.Serialize(data).Replace("\\u0026","&");}
 static string title(string data){return (string)js.Deserialize<Map>(data.TrimStart('\ufeff'))["name"];}
 static string fileFor(string name){
    if(String.IsNullOrWhiteSpace(name)||Path.GetFileName(name)!=name)throw new IOException("Invalid scene filename.");
    return Path.Combine(Scenes,name.EndsWith(".json",StringComparison.OrdinalIgnoreCase)?name:name+".json");
 }
 static bool compatible(string text){
    return !Regex.IsMatch(text,@"(?i)(obimo\.lua|obimo-color\.lua|obimo_(frame|color)_filter|easycam-studio\.lua|easycam-clean\.lua|loom\.lua|easycam_(studio|clean)_filter|""Studio: (Camera|Screen|Layout|Ambient)""|""Studio BG (Video|Picture|Colour)"")");
 }
 static string newFile(){
    var existing=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach(string file in Directory.GetFiles(Scenes,"*.json"))existing.Add(title(read(file)));
    for(int n=1;n<100;n++){
      string name=NameOfDock+(n==1?"":" "+n);
      string path=fileFor(name.Replace(" ","_"));
      if(!File.Exists(path)&&!existing.Contains(name))return path;
    }
    throw new IOException("No unused collection name.");
 }
 static string blank(string path){
    string name=Path.GetFileNameWithoutExtension(path).Replace('_',' ');
    return Json(new{name,current_scene="Studio",current_program_scene="Studio",sources=new[]{new{name="Studio",id="scene",versioned_id="scene",settings=new{items=new object[0]}}},scene_order=new[]{new{name="Studio"}},modules=new{}});
 }
 // Locate the JSON member without rewriting unrelated scene settings or numeric values.
 static int end(string s,int start){
   int depth=0;bool quote=false;
   for(int i=start;i<s.Length;i++){
    char c=s[i];
    if(quote&&c=='\\'){i++;continue;}
    if(c=='"'){quote=!quote;continue;}
    if(quote)continue;
    if(c=='{'||c=='[')depth++;
    if((c=='}'||c==']')&&--depth==0)return i+1;
   }
   throw new IOException("Invalid OBS JSON structure.");
 }
 static string scripts(string data,bool remove){
    var parsed=js.Deserialize<Map>(data.TrimStart('\ufeff'));
    var modules=Regex.Matches(data,"\"modules\"\\s*:\\s*\\{");
    if(modules.Count==0){
      if(remove)return data;
      if(parsed.ContainsKey("modules"))throw new IOException("Unexpected OBS modules format.");
      return scripts(data.Insert(data.IndexOf('{')+1,"\"modules\":{},"),false);
    }
    if(modules.Count!=1)throw new IOException("Ambiguous modules section. Use a new collection.");
    int begin=modules[0].Index+modules[0].Length-1;
    string block=data.Substring(begin,end(data,begin)-begin);
    var m=Regex.Match(block,"\"scripts-tool\"\\s*:\\s*\\[");
    int index=m.Index+m.Length-1,len=m.Success?end(block,index)-index:0;
    var entries=m.Success?js.Deserialize<List<Map>>(block.Substring(index,len)):new List<Map>();
    var owned=new[]{"obimo.lua","obimo-color.lua"}.Select(x=>slash(Path.Combine(Folder,x))).ToArray();
    if(!m.Success&&((Map)parsed["modules"]).ContainsKey("scripts-tool"))throw new IOException("Unexpected OBS script format.");
    // OBS keeps the hotkeys people chose in the script's settings: an update must not lose them.
    var kept=entries.Where(e=>e.ContainsKey("path")&&e.ContainsKey("settings")).GroupBy(e=>slash((string)e["path"]).ToLowerInvariant()).ToDictionary(g=>g.Key,g=>g.First()["settings"]);
    int removed=entries.RemoveAll(e=>e.ContainsKey("path")&&owned.Contains(slash((string)e["path"]),StringComparer.OrdinalIgnoreCase));
    if(remove&&removed==0)return data;
    if(!remove)foreach(string path in owned)entries.Add(new Map{{"path",path},{"settings",kept.ContainsKey(path.ToLowerInvariant())?kept[path.ToLowerInvariant()]:new Map()}});
    string next=m.Success?data.Remove(begin+index,len).Insert(begin+index,Json(entries)):
      data.Insert(begin+1,"\"scripts-tool\":"+Json(entries)+(((Map)parsed["modules"]).Count>0?",":""));
    if(title(next)!=title(data))throw new IOException("Scene verification failed.");
    return next;
 }
 static string dock(string ini,string collection,bool remove){
    var section=Regex.Match(ini,@"(?m)^\[BasicWindow\][ \t]*\r?$");
    var m=Regex.Match(ini,@"(?m)^ExtraBrowserDocks=([^\r\n]*)");
    var list=m.Success&&m.Groups[1].Value.Trim().Length>0?js.Deserialize<List<Map>>(m.Groups[1].Value):new List<Map>();
    int count=list.RemoveAll(x=>x.ContainsKey("uuid")&&(string)x["uuid"]==Id);
    if(remove&&count==0)return ini;
    if(!remove){
      if(list.Any(x=>x.ContainsKey("title")&&(string)x["title"]==NameOfDock))throw new IOException("A different dock already uses the name Obimo. Rename it first.");
      string url=new Uri(Path.Combine(Folder,"obimo.html")).AbsoluteUri+"?standalone&collection="+Uri.EscapeDataString(collection);
      list.Add(new Map{{"title",NameOfDock},{"url",url},{"uuid",Id}});
    }
    string line="ExtraBrowserDocks="+Json(list);
    if(m.Success)return ini.Remove(m.Index,m.Length).Insert(m.Index,line);
    string nl=ini.Contains("\r\n")?"\r\n":"\n";
    if(!section.Success)return ini+nl+"[BasicWindow]"+nl+line+nl;
    return ini.Insert(section.Index+section.Value.TrimEnd('\r').Length,nl+line);
 }
 static volatile int Phase;static volatile float Part;   // how far install() is, for the progress line
 static void payload(bool remove){
   using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("studio"))
   using(var zip=new ZipArchive(input,ZipArchiveMode.Read)){
     long all=Math.Max(1,zip.Entries.Sum(x=>x.Length)),done=0;
     foreach(var item in zip.Entries){
       if(item.Name=="")continue;
       done+=item.Length;Part=(float)done/all;
       string path=Path.GetFullPath(Path.Combine(Folder,item.FullName));
       if(!path.StartsWith(Folder+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("Unexpected package path.");
       if(remove){if(File.Exists(path))File.Delete(path);continue;}
       Directory.CreateDirectory(Path.GetDirectoryName(path));item.ExtractToFile(path,true);
     }
   }
 }
 static void update(string path,string old,string next,string backup){
    if(next==old)return;
    if(old==null){using(var stream=File.Open(path,FileMode.CreateNew,FileAccess.Write)){var b=utf.GetBytes(next);stream.Write(b,0,b.Length);}return;}
    if(read(path)!=old)throw new IOException("OBS settings changed during setup. Close OBS and try again.");
    string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
    File.WriteAllText(tmp,next,utf);File.Replace(tmp,path,backup);
 }
 // OBS ships with its WebSocket server off, and the dock cannot connect without it. OBS reads this file only when it
 // starts. A server that is already on stays exactly as it is. One switched on here always asks for a password.
 static string socket(string old,bool on){
    Map m;
    try{m=old==null?new Map{{"alerts_enabled",false},{"first_load",false}}:js.Deserialize<Map>(old.TrimStart('\ufeff'));}catch(Exception){return old;}
    if(m==null||(m.ContainsKey("server_enabled")&&true.Equals(m["server_enabled"]))==on)return old;
    m["server_enabled"]=on;
    if(on){
      m["auth_required"]=true;
      if(!m.ContainsKey("server_port"))m["server_port"]=4455;
      if(!m.ContainsKey("server_password")||String.IsNullOrEmpty(m["server_password"] as string)){
        var random=new byte[12];using(var source=System.Security.Cryptography.RandomNumberGenerator.Create())source.GetBytes(random);
        m["server_password"]=BitConverter.ToString(random).Replace("-","").ToLowerInvariant();
      }
    }
    return Json(m);
 }
 static bool running(){
   foreach(var p in Process.GetProcessesByName("obs64")){
     try{if(!File.Exists(Path.GetFullPath(Path.Combine(Path.GetDirectoryName(p.MainModule.FileName),@"..\..\portable_mode.txt"))))return true;}
     catch{return true;}
   }
   return false;
 }
 // A copy first. The old folder goes only when everything else has worked, so a problem halfway leaves the old Obimo as it was.
 static void rename(){
    string from=Inside(Old),to=Inside(New);
    var left=new HashSet<string>(Files.Select(f=>f[0]).Concat(new[]{"easycam-connection.js","easycam-cursor-cache.png","Obimo-Setup.exe","installed.txt"}),StringComparer.OrdinalIgnoreCase);
    foreach(string file in Directory.GetFiles(from,"*",SearchOption.AllDirectories)){
      string name=file.Substring(from.Length+1);if(left.Contains(name))continue;
      string next=Path.Combine(to,name);Directory.CreateDirectory(Path.GetDirectoryName(next));File.Copy(file,next,true);
    }
    File.Copy(Path.Combine(from,"installed.txt"),Path.Combine(to,"installed.txt"),true);     // last: from now on Folder is the new one
 }
 // The scenes keep their frames, colors, backgrounds and hotkeys: only the names in them change.
 static string modern(string scene){
    scene=Regex.Replace(scene,"(\"name\"\\s*:\\s*\")EasyCam (Studio|Clean)(\"\\s*,(?:\\s*\"uuid\"\\s*:\\s*\"[^\"]*\"\\s*,)?\\s*\"id\"\\s*:\\s*\"easycam_(?:studio|clean)_filter\")",m=>m.Groups[1].Value+(m.Groups[2].Value=="Clean"?"Obimo Clean":"Obimo")+m.Groups[3].Value);
    scene=scene.Replace("\"easycam_studio_filter\"","\"obimo_frame_filter\"").Replace("\"easycam_clean_filter\"","\"obimo_color_filter\"");
    foreach(string line in new[]{"/","\\\\"}){           // a path in OBS's file has slashes, or doubled backslashes
      Func<string,string> at=name=>Inside(name).Replace("\\",line)+line;
      foreach(var file in Files)scene=Regex.Replace(scene,Regex.Escape(at(Old)+file[0]),(at(New)+file[1]).Replace("$","$$"),RegexOptions.IgnoreCase);
      scene=Regex.Replace(scene,Regex.Escape(at(Old)),at(New).Replace("$","$$"),RegexOptions.IgnoreCase);
    }
    return scene;
 }
 static string install(string path,bool remove,bool test=false){
    if(!test&&Open())throw new IOException("Close your regular OBS window and its tray icon, then try again.");
    if(!fromOld)return change(path,remove,test,x=>x);
    bool there=Directory.Exists(Inside(New));string name;
    try{rename();name=change(path,remove,test,modern);}
    catch{try{File.Delete(Path.Combine(Inside(New),"installed.txt"));if(!there)Directory.Delete(Inside(New),true);}catch(Exception){}throw;}
    try{File.Delete(Path.Combine(Inside(Old),"installed.txt"));Directory.Delete(Inside(Old),true);}catch(Exception){}
    return name;
 }
 static string change(string path,bool remove,bool test,Func<string,string> names){
    bool previous=File.Exists(Marker);
    string raw=read(Ini), old=File.Exists(path)?read(path):null;
    if(!previous&&old!=null&&!compatible(old))throw new IOException("These scenes still hold an older Obimo. Try again and choose a new, empty set of scenes.");
    if(previous&&old==null&&!remove)throw new IOException("The scenes Obimo was in are gone. Remove Obimo first, then install it again.");
    string collection=old==null?blank(path):names(old),name=title(collection);
    string scene=scripts(collection,remove), next=dock(raw,name,remove);
    string server=File.Exists(Socket)?read(Socket):null, serverNext=remove&&!File.Exists(Switched)?server:socket(server,!remove);
    string backup=Path.Combine(cfg,"obimo-backups",DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N").Substring(0,6));
    Directory.CreateDirectory(backup);
    string oldScene=Path.Combine(backup,Path.GetFileName(path));
    if(!remove)payload(false);
    if(!remove){Part=0;Phase=1;}
    if(!test&&Open())throw new IOException("OBS opened during setup. Close it and retry.");
    if(!remove||old!=null)update(path,old,scene,oldScene);
    try{
      update(Ini,raw,next,Path.Combine(backup,"user.ini"));Phase=remove?1:2;
      if(serverNext!=server){                   // no backup copy: this file holds the password
        Directory.CreateDirectory(Path.GetDirectoryName(Socket));update(Socket,server,serverNext,null);
        if(!remove)File.WriteAllText(Switched,"Obimo Setup turned on the OBS WebSocket server. Remove turns it off again.",utf);
      }
      if(remove){
        Phase=2;payload(true);File.Delete(Path.Combine(Folder,"obimo-connection.js"));File.Delete(Switched);File.Delete(Marker);
      }else File.WriteAllText(Marker,Path.GetFileName(path),utf);
    }catch{
      if(serverNext!=server&&File.Exists(Socket)&&read(Socket)==serverNext){
         if(server==null)File.Delete(Socket);else update(Socket,serverNext,server,null);
         if(!remove)File.Delete(Switched);
      }
      if(next!=raw&&read(Ini)==next)update(Ini,next,raw,null);
      if(old!=scene&&File.Exists(path)&&read(path)==scene){
         if(old==null)File.Delete(path);else update(path,scene,old,null);
      }
      throw;
    }
    return name;
 }
 static int check(){
   cfg=Path.Combine(Path.GetTempPath(),"Obimo-Check-"+Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(Scenes);
   string ini="[BasicWindow]\r\nExtraBrowserDocks=[{\"title\":\"Unrelated\",\"uuid\":\"other\",\"url\":\"about:blank\"}]\r\n[Basic]\r\nProfile=Keep me\r\n";
   File.WriteAllText(Ini,ini,utf);
   string path=fileFor("Original");
   string original="{\"name\":\"Same & more\",\"sources\":[{\"settings\":{\"gain\":1.23456000}}],\"modules\":{\"other\":{\"value\":1},\"scripts-tool\":[{\"path\":\"another.lua\",\"settings\":{\"arr\":[1,2]}}]}}";
   File.WriteAllText(path,original,utf);
   install(path,false,true);install(path,false,true);
   if(Regex.Matches(read(Ini),Id).Count!=1||Regex.Matches(read(path),"obimo.lua").Count!=1||!read(Ini).Contains("Unrelated")||!read(path).Contains("1.23456000"))return 2;
   File.WriteAllText(path,new Regex("(obimo\\.lua\",\"settings\":\\{)").Replace(read(path),"$1\"hk_bubble\":[{\"key\":\"OBS_KEY_1\"}]",1),utf);
   install(path,false,true);if(!read(path).Contains("OBS_KEY_1"))return 13;
   install(path,true,true);
   if(read(Ini)!=ini||read(path)!=original)return 3;
   File.WriteAllText(Ini,"[BasicWindow]\nFirstRun=false\n",utf);
   path=newFile();install(path,false,true);
   if(!read(Ini).Contains("Obimo")||!read(path).Contains("obimo-color.lua"))return 4;
   install(path,true,true);
   if(read(Ini).Contains(Id)||read(path).Contains("obimo.lua"))return 5;
   // WebSocket: off or missing is turned on with a password and off again by Remove. Already on is left alone.
   File.Delete(Socket);install(path,false,true);install(path,false,true);
   var made=js.Deserialize<Map>(read(Socket));
   if(!true.Equals(made["server_enabled"])||!true.Equals(made["auth_required"])||((string)made["server_password"]).Length<16||!4455.Equals(made["server_port"]))return 8;
   install(path,true,true);
   if(!false.Equals(js.Deserialize<Map>(read(Socket))["server_enabled"])||File.Exists(Switched))return 9;
   File.WriteAllText(Socket,"{\"auth_required\":false,\"server_enabled\":false,\"server_password\":\"keep-this-one\",\"server_port\":4466}",utf);
   install(path,false,true);made=js.Deserialize<Map>(read(Socket));
   if(!true.Equals(made["server_enabled"])||!true.Equals(made["auth_required"])||(string)made["server_password"]!="keep-this-one"||!4466.Equals(made["server_port"]))return 10;
   install(path,true,true);
   string own="{\n \"auth_required\": false,\n \"server_enabled\": true,\n \"server_port\": 4466\n}";
   File.WriteAllText(Socket,own,utf);install(path,false,true);if(read(Socket)!=own)return 11;
   install(path,true,true);if(read(Socket)!=own)return 12;
   string scene="{\"name\":\"x\",\"sources\":[{\"id\":\"color_source\",\"name\":\"c\",\"settings\":{}},{\"id\":\"scene\",\"name\":\"Live\",\"settings\":{\"items\":[{\"name\":\"Mic\",\"visible\":true},{\"name\":\"Studio: Layout\",\"visible\":#}]}}]}";
   if(String.Join(",",studioOn(scene.Replace("#","true")))!="Live"||studioOn(scene.Replace("#","false")).Count!=0||studioOn(read(path)).Count!=0)return 7;
   return checkOld();
 }
 // The change from 6.9.0: everything comes along under its new name, nothing old stays, and a problem halfway changes nothing.
 static int checkOld(){
   foreach(string file in Directory.GetFiles(Scenes))File.Delete(file);
   string path=fileFor("EasyCam_Studio"),from=slash(Inside(Old))+"/",to=slash(Inside(New))+"/";
   Action old=()=>{
     foreach(string name in new[]{Old,New})if(Directory.Exists(Inside(name)))Directory.Delete(Inside(name),true);
     Directory.CreateDirectory(Path.Combine(Inside(Old),"plates"));
     foreach(string name in Files.Select(f=>f[0]).Concat(new[]{"studio.js","easycam-connection.js","Obimo-Setup.exe",@"plates\Iris.jpg","my-own.png"}))File.WriteAllText(Path.Combine(Inside(Old),name),"old "+name,utf);
     File.WriteAllText(Path.Combine(Inside(Old),"installed.txt"),"EasyCam_Studio.json",utf);
     File.WriteAllText(Ini,"[BasicWindow]\nExtraBrowserDocks=[{\"title\":\"Obimo\",\"url\":\"file:///"+from+"easycam-studio-v5.html?standalone&collection=EasyCam%20Studio\",\"uuid\":\""+Id+"\"}]\n",utf);
     File.WriteAllText(path,"{\n \"name\": \"EasyCam Studio\",\n \"sources\": [\n  {\"name\": \"EasyCam · Discord\", \"id\": \"window_capture\"},\n  {\"name\": \"Studio: Screen\", \"id\": \"scene\", \"settings\": {\"gain\": 1.23456000}, \"filters\": [\n   {\"name\": \"EasyCam Studio\",\n \"uuid\": \"a-1\",\n \"id\": \"easycam_studio_filter\",\n \"versioned_id\": \"easycam_studio_filter\", \"settings\": {\"radius\": 32}},\n   {\"name\": \"EasyCam Clean\", \"id\": \"easycam_clean_filter\", \"versioned_id\": \"easycam_clean_filter\"}]},\n  {\"name\": \"Studio BG Picture\", \"id\": \"image_source\", \"settings\": {\"file\": \""+from+"plates/Iris.jpg\", \"b\": \""+Inside(Old).Replace("\\","\\\\")+"\\\\my-own.png\"}}],\n \"modules\": {\"scripts-tool\": [{\"path\": \""+from+"loom.lua\", \"settings\": {\"hk_next\": [{\"key\": \"OBS_KEY_N\"}]}}, {\"path\": \""+from+"easycam-clean.lua\", \"settings\": {}}]}}",utf);
   };
   Func<int> all=()=>Directory.GetFiles(Inside(Old),"*",SearchOption.AllDirectories).Length;
   old();
   if(!fromOld||install(path,false,true)!="EasyCam Studio"||fromOld||Directory.Exists(Inside(Old)))return 20;
   string now=read(path);var left=js.Deserialize<Map>(now);
   if(Regex.IsMatch(now,"easycam_|loom\\.lua|easycam-")||now.Contains("\"EasyCam Clean\"")||Regex.Matches(now,"EasyCam Studio").Count!=1)return 21;
   if(!now.Contains("\"name\": \"Obimo\"")||!now.Contains("\"name\": \"Obimo Clean\"")||Regex.Matches(now,"obimo_frame_filter").Count!=2||Regex.Matches(now,"obimo_color_filter").Count!=2)return 22;
   if(!now.Contains("1.23456000")||!now.Contains("OBS_KEY_N")||!now.Contains("EasyCam · Discord")||!now.Contains(to+"plates/Iris.jpg")||!now.Contains("obimo\\\\my-own.png")||Regex.Matches(now,Regex.Escape(to+"obimo.lua")).Count!=1)return 23;
   if(!read(Ini).Contains(to+"obimo.html?standalone&collection=EasyCam%20Studio")||read(Ini).Contains("easycam-"))return 24;
   if(read(Path.Combine(Folder,"my-own.png"))!="old my-own.png"||!File.Exists(Path.Combine(Folder,"obimo.html"))||Directory.GetFiles(Folder,"*",SearchOption.AllDirectories).Any(f=>Regex.IsMatch(Path.GetFileName(f),"easycam|loom")))return 25;
   install(path,false,true);if(read(path)!=now)return 26;                          // once more: nothing changes
   // Halfway a problem: the scenes are in use by another program. The old Obimo stays, complete.
   old();string scenes=read(path),ini=read(Ini);int files=all();bool failed=false;
   using(File.Open(path,FileMode.Open,FileAccess.Read,FileShare.Read))try{install(path,false,true);}catch(Exception){failed=true;}
   if(!failed||!fromOld||Directory.Exists(Inside(New))||all()!=files||read(path)!=scenes||read(Ini)!=ini)return 27;
   // Remove, straight from 6.9.0.
   install(path,true,true);if(Directory.Exists(Inside(Old))||File.Exists(Marker)||read(Ini).Contains(Id)||read(path).Contains("obimo.lua"))return 28;
   return 0;
 }
 // ---- the window: the name writes itself like in the dock, then three steps. Same letters, same timing, one file: studio-wordmark.js
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);
 static Color Back=Color.FromArgb(10,10,10),Ink=Color.FromArgb(237,237,237),Soft=Color.FromArgb(170,170,170),Glow=Color.FromArgb(242,54,79);
 static Color blend(Color c,float n){n=Math.Max(0,Math.Min(1,n));return Color.FromArgb((int)(Back.R+(c.R-Back.R)*n),(int)(Back.G+(c.G-Back.G)*n),(int)(Back.B+(c.B-Back.B)*n));}
 static float k=1;                       // screen scale: 1 at 100 %, 2 at 200 %
 static int px(double n){return (int)Math.Round(n*k);}
 static PrivateFontCollection fonts=new PrivateFontCollection();
 static IntPtr fontData;                 // GDI+ keeps reading this memory while the window is open
 static Font hand(float size){return new Font(fonts.Families[0],size*k,FontStyle.Regular,GraphicsUnit.Pixel);}
 static void loadFont(){
   if(fonts.Families.Length>0)return;
   using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("font")){
     var data=new byte[input.Length];int at=0,n;while(at<data.Length&&(n=input.Read(data,at,data.Length-at))>0)at+=n;
     fontData=Marshal.AllocCoTaskMem(data.Length);Marshal.Copy(data,0,fontData,data.Length);fonts.AddMemoryFont(fontData,data.Length);
   }
 }
 class Mark : Control {
   const float Write=1500,Lift=22,Rise=420,Grab=160,Wobble=550;
   class Stroke{public PointF[] line;public float length,start,time;}
   class Letter{public GraphicsPath shape;public float pen;public List<Stroke> strokes=new List<Stroke>();}
   List<Letter> letters=new List<Letter>();float width,scale,rise;
   GraphicsPath hole;List<KeyValuePair<Color,GraphicsPath>> peek,hands;   // who looks out of the O, and holds on to it
   public float Out;               // 0: Peek is in the O, 1: Peek is somewhere else
   public float Now=0,End,Still;   // the steps appear at End; the ring wobbles until Still
   static PointF[] points(object list){
     var n=((System.Collections.IEnumerable)list).Cast<object>().Select(Convert.ToSingle).ToArray();
     return Enumerable.Range(0,n.Length/2).Select(i=>new PointF(n[i*2],n[i*2+1])).ToArray();
   }
   static GraphicsPath outline(object shape){
     var p=new GraphicsPath(FillMode.Winding);
     foreach(var contour in (System.Collections.IEnumerable)shape)p.AddPolygon(points(contour));
     return p;
   }
   static List<KeyValuePair<Color,GraphicsPath>> filled(object parts){
     return ((System.Collections.IEnumerable)parts).Cast<Map>().Select(p=>new KeyValuePair<Color,GraphicsPath>(ColorTranslator.FromHtml((string)p["fill"]),outline(p["shape"]))).ToList();
   }
   static Stroke stroke(object list){
     var s=new Stroke{line=points(list)};
     for(int i=1;i<s.line.Length;i++)s.length+=gap(s.line[i-1],s.line[i]);
     return s;
   }
   static float gap(PointF a,PointF b){return (float)Math.Sqrt((a.X-b.X)*(a.X-b.X)+(a.Y-b.Y)*(a.Y-b.Y));}
   public Mark(int w){
     DoubleBuffered=true;SetStyle(ControlStyles.Selectable,false);BackColor=Back;AccessibleName="Obimo";AccessibleRole=AccessibleRole.StaticText;
     string text;
     using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("studio"))
     using(var zip=new ZipArchive(input,ZipArchiveMode.Read))
     using(var reader=new StreamReader(zip.GetEntry("studio-wordmark.js").Open(),Encoding.UTF8))text=reader.ReadToEnd();
     int from=text.IndexOf("={")+1;
     var mark=js.Deserialize<Map>(text.Substring(from,text.LastIndexOf('}')-from+1));
     width=Convert.ToSingle(mark["width"]);scale=w/width;
     Size=new Size(w,(int)(Convert.ToSingle(mark["height"])*scale));
     foreach(Map entry in (System.Collections.IEnumerable)mark["letters"]){
       var letter=new Letter{shape=outline(entry["shape"]),pen=Convert.ToSingle(entry["pen"])};
       foreach(var one in (System.Collections.IEnumerable)entry["strokes"])letter.strokes.Add(stroke(one));
       letters.Add(letter);
     }
     float total=letters.Sum(l=>l.strokes.Sum(s=>s.length)),at=150;
     foreach(var s in letters.SelectMany(l=>l.strokes)){s.start=at;s.time=s.length/total*Write;at+=s.time+Lift;}
     hole=outline(mark["hole"]);peek=filled(mark["peek"]);hands=filled(mark["hands"]);rise=at;End=at+Rise+Grab;Still=End+Wobble;
   }
   // The O with Peek in it, on its own. x and y are the middle.
   public void Head(Graphics g,float x,float y,float size){
     var ring=letters[0].shape.GetBounds();var state=g.Save();float s=size/ring.Height;
     g.TranslateTransform(x,y);g.ScaleTransform(s,s);g.TranslateTransform(-ring.X-ring.Width/2,-ring.Y-ring.Height/2);
     using(var back=new SolidBrush(Back)){g.FillPath(back,hole);}
     using(var ink=new SolidBrush(Ink))g.FillPath(ink,letters[0].shape);
     var clip=g.Save();g.SetClip(hole,CombineMode.Intersect);
     foreach(var part in peek)using(var fill=new SolidBrush(part.Key))g.FillPath(fill,part.Value);
     g.Restore(clip);
     foreach(var part in hands)using(var fill=new SolidBrush(part.Key))g.FillPath(fill,part.Value);
     g.Restore(state);
   }
   // Peek outside of the O, with a body that goes on below. x and y move the eyes.
   public void Peek(Graphics g,float x,float y){
     using(var fill=new SolidBrush(peek[0].Key))g.FillPolygon(fill,new[]{new PointF(211.2f,641),new PointF(707.1f,568),new PointF(707.1f,1500),new PointF(211.2f,1500)});
     for(int i=0;i<peek.Count;i++){
       var state=g.Save();if(i==2||i==4)g.TranslateTransform(x,y);
       using(var fill=new SolidBrush(peek[i].Key))g.FillPath(fill,peek[i].Value);
       g.Restore(state);
     }
   }
   public void Hand(Graphics g,int side,Color? edge=null){
     for(int i=side*2;i<side*2+2&&i<hands.Count;i++){
       using(var fill=new SolidBrush(hands[i].Key))g.FillPath(fill,hands[i].Value);
       if(edge!=null&&i==side*2)using(var line=new Pen(edge.Value,9))g.DrawPath(line,hands[i].Value);
     }
   }
   // The part of the stroke the pen has drawn by now.
   PointF[] drawn(Stroke s){
     float left=s.length*Math.Min(1,(Now-s.start)/s.time);
     if(left<=0)return null;
     var part=new List<PointF>{s.line[0]};
     for(int i=1;i<s.line.Length&&left>0;i++){
       PointF a=s.line[i-1],b=s.line[i];float n=gap(a,b),t=n==0?1:Math.Min(1,left/n);
       part.Add(new PointF(a.X+(b.X-a.X)*t,a.Y+(b.Y-a.Y)*t));left-=n;
     }
     return part.ToArray();
   }
   // The ring gives a little when Peek grabs it. Same steps as peekWobble in studio.css: when, angle, wide, high.
   static readonly float[][] Steps={new float[]{0,0,1,1},new float[]{.25f,-5,1.05f,.95f},new float[]{.55f,3,.97f,1.03f},new float[]{.8f,-1,1,1},new float[]{1,0,1,1}};
   void wobble(Graphics g){
     float t=(Now-End)/Wobble;if(t<=0||t>=1)return;
     int i=1;while(t>Steps[i][0])i++;
     float[] a=Steps[i-1],b=Steps[i];float k=(t-a[0])/(b[0]-a[0]);k=k*k*(3-2*k);
     var r=letters[0].shape.GetBounds();float x=r.X+r.Width/2,y=r.Y+r.Height/2;
     g.TranslateTransform(x,y);g.RotateTransform(a[1]+(b[1]-a[1])*k);g.ScaleTransform(a[2]+(b[2]-a[2])*k,a[3]+(b[3]-a[3])*k);g.TranslateTransform(-x,-y);
   }
   protected override void OnPaint(PaintEventArgs e){
     var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.PixelOffsetMode=PixelOffsetMode.HighQuality;g.ScaleTransform(scale,scale);
     using(var ink=new SolidBrush(Ink)){
       foreach(var letter in letters){
         var last=letter.strokes[letter.strokes.Count-1];
         if(Now>=last.start+last.time){var flat=g.Save();if(letter==letters[0])wobble(g);g.FillPath(ink,letter.shape);g.Restore(flat);continue;}
         using(var tip=new Pen(Color.White,letter.pen){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round})
         using(var seen=new Region()){
           seen.MakeEmpty();bool any=false;
           foreach(var s in letter.strokes){
             var part=drawn(s);if(part==null)continue;
             using(var path=new GraphicsPath(FillMode.Winding)){path.AddLines(part);path.Widen(tip);path.FillMode=FillMode.Winding;seen.Union(path);any=true;}
           }
           if(!any)break;
           g.SetClip(seen,CombineMode.Replace);g.FillPath(ink,letter.shape);g.ResetClip();
         }
       }
       if(Now<=rise)return;
       wobble(g);
       float left=1-Math.Min(1,(Now-rise)/Rise);
       g.SetClip(hole,CombineMode.Replace);var level=g.Save();g.TranslateTransform(0,Math.Max(left*left*left,Out)*hole.GetBounds().Height);
       foreach(var part in peek)using(var fill=new SolidBrush(part.Key))g.FillPath(fill,part.Value);
       g.Restore(level);g.ResetClip();
       float held=Math.Min(Math.Min(1,(Now-rise-Rise)/Grab),1-Out*4);if(held<=0)return;
       foreach(var part in hands)using(var fill=new SolidBrush(Color.FromArgb((int)(255*held),part.Key)))g.FillPath(fill,part.Value);
     }
   }
 }
 class Words : Label {                   // a plain Label draws this font with jagged edges
   protected override void OnPaint(PaintEventArgs e){e.Graphics.TextRenderingHint=TextRenderingHint.AntiAlias;base.OnPaint(e);}
 }
 class Pick : ComboBox {                 // the standard list has a white edge and arrow that cannot be recoloured
   protected override void WndProc(ref Message m){
     base.WndProc(ref m);if(m.Msg!=0xF)return;
     using(var g=Graphics.FromHwnd(Handle))using(var face=new SolidBrush(Color.FromArgb(28,28,28)))using(var edge=new Pen(Focused?Glow:Color.FromArgb(70,70,70),k))using(var arrow=new Pen(Enabled?Ink:Color.FromArgb(28,28,28),1.6f*k)){
       int side=px(32);
       g.FillRectangle(face,Width-side,0,side,Height);g.DrawRectangle(edge,k/2,k/2,Width-k,Height-k);
       using(var inner=new Pen(face,px(3)))g.DrawRectangle(inner,k+px(3)/2f,k+px(3)/2f,Width-2*k-px(3),Height-2*k-px(3));
       g.SmoothingMode=SmoothingMode.AntiAlias;float x=Width-side/2f,y=Height/2f;
       g.DrawLines(arrow,new[]{new PointF(x-5*k,y-2.5f*k),new PointF(x,y+2.5f*k),new PointF(x+5*k,y-2.5f*k)});
     }
   }
   protected override void OnEnabledChanged(EventArgs e){base.OnEnabledChanged(e);Invalidate();}
 }
 // Three small sounds: a button goes down, comes up, and Obimo is ready. Made by tools/make-sounds.cjs. They only answer the person.
 static Dictionary<string,System.Media.SoundPlayer> players=new Dictionary<string,System.Media.SoundPlayer>();
 static Action<string> Hear=name=>{
   try{
     if(!players.ContainsKey(name)){var p=new System.Media.SoundPlayer(Assembly.GetExecutingAssembly().GetManifestResourceStream(name));p.Load();players[name]=p;}
     players[name].Play();
   }catch(Exception){}                   // no sound card is no reason to stop
 };
 // Built like the buttons on the website: a face on a thick lower edge. It rises when it comes, sinks when you press it and springs back.
 class HandButton : Button {
   public bool Primary;public float Shown=1;public Action<Graphics> Behind,Front;public Action Moved;
   float sink,speed,warm;bool over,down,pressed;Timer spring=new Timer{Interval=15};
   public bool Down {get{return down;}}
   public bool Still {get{return !spring.Enabled;}}
   public float Drop {get{return px(5)*Math.Max(-.3f,Math.Min(.85f,Shown<1?1-Factory.Back(Shown):sink));}}      // how far the face is down now
   public HandButton(){
     SetStyle(ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.OptimizedDoubleBuffer,true);Cursor=Cursors.Hand;
     spring.Tick+=(s,e)=>{
       float goal=down?.85f:0,heat=over?1:0;
       speed=(speed+(goal-sink)*.34f)*.62f;sink+=speed;warm+=(heat-warm)*.25f;
       if(Math.Abs(speed)<.01f&&Math.Abs(goal-sink)<.02f&&Math.Abs(heat-warm)<.02f){sink=goal;speed=0;warm=heat;spring.Stop();}
       moved();
     };
   }
   void moved(){Invalidate();if(Moved!=null)Moved();}
   public void Press(bool on){on=on&&Enabled;if(on==down)return;down=on;if(on){pressed=true;sink=Math.Max(sink,.6f);}Hear(on?"press":"release");spring.Start();moved();}
   public void Nudge(){speed=.5f;spring.Start();}      // something landed on it
   protected override void OnMouseEnter(EventArgs e){over=true;spring.Start();base.OnMouseEnter(e);}
   protected override void OnMouseLeave(EventArgs e){over=pressed=false;spring.Start();base.OnMouseLeave(e);}
   protected override void OnMouseDown(MouseEventArgs e){if(e.Button==MouseButtons.Left)Press(true);base.OnMouseDown(e);}
   protected override void OnMouseUp(MouseEventArgs e){Press(false);base.OnMouseUp(e);}
   protected override void OnKeyDown(KeyEventArgs e){if(e.KeyCode==Keys.Space)Press(true);base.OnKeyDown(e);}
   protected override void OnKeyUp(KeyEventArgs e){Press(false);base.OnKeyUp(e);}
   protected override void OnClick(EventArgs e){if(!pressed){Hear("press");Nudge();}pressed=false;base.OnClick(e);}      // the Enter key presses it too
   protected override void OnLostFocus(EventArgs e){Press(false);base.OnLostFocus(e);}
   protected override void OnEnabledChanged(EventArgs e){Press(false);base.OnEnabledChanged(e);}
   protected override void Dispose(bool all){if(all)spring.Dispose();base.Dispose(all);}
   static Color mix(Color a,Color b,float n){return Color.FromArgb((int)(a.R+(b.R-a.R)*n),(int)(a.G+(b.G-a.G)*n),(int)(a.B+(b.B-a.B)*n));}
   protected override void OnPaint(PaintEventArgs e){
     var g=e.Graphics;g.Clear(Back);g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=TextRenderingHint.AntiAlias;
     float n=Shown*(Enabled?1:.4f),deep=px(5),drop=Drop,wide=Width-px(6)-1,high=Height-px(6)-1-deep;if(Behind!=null)Behind(g);
     Color face=down?Glow:Primary?mix(Ink,Color.White,warm):mix(Color.FromArgb(22,22,22),Color.FromArgb(38,38,38),warm);
     Color lip=down?Color.FromArgb(168,30,51):Primary?Color.FromArgb(143,143,143):Color.FromArgb(61,61,61);
     using(var shape=round(new RectangleF(px(3),px(3)+deep,wide,high),px(9)))using(var fill=new SolidBrush(blend(lip,n)))g.FillPath(fill,shape);
     using(var shape=round(new RectangleF(px(3),px(3)+drop,wide,high),px(9)))using(var fill=new SolidBrush(blend(face,n))){
       g.FillPath(fill,shape);
       if(!Primary&&!down)using(var edge=new Pen(blend(lip,n),k))g.DrawPath(edge,shape);
     }
     if(Focused&&ShowFocusCues)using(var ring=new Pen(Glow,k*1.5f))using(var shape=round(new RectangleF(k,k,Width-2*k-1,Height-2*k-1),px(11)))g.DrawPath(ring,shape);
     using(var ink=new SolidBrush(down?Color.White:Primary?Color.FromArgb(10,10,10):blend(Ink,n)))
     using(var middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})
       g.DrawString(Text,Font,ink,new RectangleF(0,px(1)+drop,Width,Height-deep),middle);
     if(Front!=null)Front(g);
   }
   static GraphicsPath round(RectangleF r,float n){
     var p=new GraphicsPath();n*=2;
     p.AddArc(r.X,r.Y,n,n,180,90);p.AddArc(r.Right-n,r.Y,n,n,270,90);p.AddArc(r.Right-n,r.Bottom-n,n,n,0,90);p.AddArc(r.X,r.Bottom-n,n,n,90,90);p.CloseFigure();return p;
   }
 }
 // ---- the steps: the window looks at OBS by itself and always shows the one thing to do next
 enum Page{NoObs,OldObs,FirstRun,Ready,Working,Done,Ask,Removed,Problem}
 const int StepTop=196,StepGap=88,Low=492;
 const string Discord="https://discord.gg/h5DkTZNVdM",GetObs="https://obsproject.com/download";
 // What this window sees and starts. tools/check-setup.cjs replaces these, so a test never touches the real OBS.
 static Func<string> Find=findObs;
 static Func<bool> Open=running;
 static Func<int> ObsVersion=()=>FileVersionInfo.GetVersionInfo(Obs).FileMajorPart;
 static Action<string,string> Launch=(file,args)=>Process.Start(args==null?new ProcessStartInfo(file){UseShellExecute=true}:new ProcessStartInfo(file,args){WorkingDirectory=Path.GetDirectoryName(file),UseShellExecute=false});
 static string AppKey=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Obimo";
 static string Mine {get{return Assembly.GetExecutingAssembly().Location;}}
 static string Kept {get{return Path.Combine(Folder,"Obimo-Setup.exe");}}
 static string Version {get{return Assembly.GetExecutingAssembly().GetName().Version.ToString(3);}}
 static string Installed(){
   if(!File.Exists(Marker))return null;
   string page=Path.Combine(Folder,Files[0][fromOld?0:1]);
   var m=File.Exists(page)?Regex.Match(read(page),"const VERSION = \"([\\d.]+)\""):Match.Empty;
   return m.Success?m.Groups[1].Value:"";
 }
 // Windows Settings > Apps lists Obimo, and its Uninstall opens this window. Losing this entry never spoils an install.
 static void listed(bool remove){
   try{
     if(remove){Registry.CurrentUser.DeleteSubKeyTree(AppKey,false);if(!Mine.Equals(Kept,StringComparison.OrdinalIgnoreCase))File.Delete(Kept);
       foreach(string sub in new[]{"backgrounds","plates","studio-setup",""}){string dir=Path.Combine(Folder,sub);if(Directory.Exists(dir)&&!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);}
       return;}
     if(!Mine.Equals(Kept,StringComparison.OrdinalIgnoreCase))File.Copy(Mine,Kept,true);
     using(var key=Registry.CurrentUser.CreateSubKey(AppKey)){
       key.SetValue("DisplayName","Obimo");key.SetValue("DisplayVersion",Version);key.SetValue("Publisher","Momo");
       key.SetValue("DisplayIcon",Kept);key.SetValue("InstallLocation",Folder);key.SetValue("HelpLink",Discord);
       key.SetValue("UninstallString","\""+Kept+"\" /remove");key.SetValue("NoModify",1);key.SetValue("NoRepair",1);
       key.SetValue("EstimatedSize",(int)(Directory.GetFiles(Folder,"*",SearchOption.AllDirectories).Sum(f=>new FileInfo(f).Length)/1024));
     }
   }catch(Exception){}
 }
 static bool closeObs(){
   bool asked=false;
   foreach(var p in Process.GetProcessesByName("obs64"))try{asked|=p.CloseMainWindow();}catch(Exception){}
   return asked;                         // false: OBS only shows its small icon near the clock
 }
 Mark mark;
 Label lead,note;Label[] titles=new Label[3],texts=new Label[3];
 HandButton left,right;Action onLeft,onRight;
 ComboBox choices;
 Page page;string seen="",current,linked,madeIn,problem;bool removing,hiding,intro=true;
 int top=StepTop,gap=StepGap;            // while Peek works, the steps make room
 float seat,party=1,last;                // seat: 0 Peek is in the O, .5 on the way or at work, 1 behind the button
 string[] marks=new string[3];           // "1".."3", "ok", "now", "!" or empty
 float[] inked={1,1,1};                  // how much of each tick is drawn
 Timer timer=new Timer{Interval=15},watch=new Timer{Interval=600};
 Stopwatch clock=Stopwatch.StartNew();
 float shown,born,span=650,filled;       // shown: 0 while the name is being written, 1 when the steps are fully visible
 System.Threading.Thread work;Exception failure;
 Label label(int x,int y,int width,int height,float size){
   var c=new Words{Left=px(x),Top=px(y),Width=px(width),Height=px(height),Font=hand(size),ForeColor=Back,BackColor=Back,UseCompatibleTextRendering=true,UseMnemonic=false};
   c.Click+=(s,e)=>skip();Controls.Add(c);return c;
 }
 HandButton button(int x,int width,bool primary){
   var b=new HandButton{Left=px(x),Top=px(Low),Width=px(width),Height=px(55),Primary=primary,Font=hand(18),Shown=0,Visible=false};
   Controls.Add(b);return b;
 }
 void say(int n,string mark,string title,string text){if(mark=="ok"&&marks[n]!="ok")inked[n]=0;marks[n]=mark;titles[n].Text=title;texts[n].Text=text;}
 void offer(string leftText,Action leftAction,string rightText,Action rightAction){
   left.Text=leftText??"";onLeft=leftAction;right.Text=rightText??"";onRight=rightAction;
   left.Enabled=leftAction!=null;right.Enabled=rightAction!=null;
 }
 float step(int n){return Math.Max(0,Math.Min(1,shown*2.2f-n*.4f));}   // one after the other
 void show(){
   lead.ForeColor=blend(Ink,step(0));note.ForeColor=blend(Color.FromArgb(125,125,125),step(2));
   for(int i=0;i<3;i++){titles[i].ForeColor=blend(marks[i]=="later"?Color.FromArgb(125,125,125):Ink,step(i));texts[i].ForeColor=blend(marks[i]=="later"?Color.FromArgb(105,105,105):Soft,step(i));}
   foreach(var b in new[]{left,right}){b.Shown=step(2);b.Visible=shown>0&&b.Text!="";b.Invalidate();}
   choices.Visible=shown>=1&&choices.Items.Count>0;if(top==StepTop)texts[2].Visible=texts[2].Text!="";
   Invalidate();
 }
 void tick(){
   float now=clock.ElapsedMilliseconds,passed=Math.Min(60,now-last);last=now;
   if(mark.Now<mark.Still){mark.Now=now;mark.Invalidate();}
   if(shown<1&&now>=born){
     shown=Math.Max(0,Math.Min(1,(now-born)/span));show();
     if(shown>=1){intro=false;ActiveControl=right.Text!=""&&right.Enabled?(Control)right:null;}
   }
   bool calm=sit(passed,now);
   for(int i=0;i<3;i++)if(inked[i]<1&&step(i)>.7f){inked[i]=Math.Min(1,inked[i]+passed/280);Invalidate(new Rectangle(px(28),px(top+i*gap-6),px(50),px(52)));calm=false;break;}   // one tick after the other
   calm&=marks.Zip(inked,(m,n)=>m!="ok"||n>=1).All(x=>x);
   if(page==Page.Working)working(passed);
   else if(calm&&shown>=1&&mark.Now>=mark.Still)timer.Stop();
 }
 // Peek is only ever in one place: in the O, behind the button that installs, or at work.
 bool Waiting {get{return page==Page.Ready&&onRight!=null&&right.Text!="Close OBS";}}
 bool Factoring {get{return page==Page.Working&&!removing;}}
 bool sit(float passed,float now){
   float goal=Waiting?1:Factoring?.5f:0;
   if(party<1){party=Math.Min(1,party+passed/900);Invalidate(new Rectangle(0,0,Width,px(130)));}
   if(seat==goal)return party>=1;
   if(goal==1&&seat==0&&(shown<1||mark.Now<mark.Still||now<born+span+600))return false;      // first the words, then Peek
   float was=seat;seat=seat<goal?Math.Min(goal,seat+passed/900):Math.Max(goal,seat-passed/(goal==0?900:350));
   if(was<.76f&&seat>=.76f)right.Nudge();      // the hands land on the button
   mark.Out=Math.Min(1,seat/.45f);mark.Invalidate();right.Invalidate();Invalidate(new Rectangle(0,right.Top-px(70),Width,px(72)));
   return false;
 }
 void peeker(Graphics g,bool hold){
   float up=Math.Max(0,(seat-.55f)/.45f);if(up<=0||page==Page.Working&&removing)return;
   var state=g.Save();float s=.108f*k;g.SmoothingMode=SmoothingMode.AntiAlias;
   if(!hold)g.SetClip(new RectangleF(0,0,Width,right.Top+px(12)),CombineMode.Intersect);     // the rest of Peek stays behind the button
   g.TranslateTransform(right.Right-px(46),right.Top+px(3)+right.Drop);g.ScaleTransform(s,s);g.TranslateTransform(-459,-790);
   if(!hold){g.TranslateTransform(0,494*(1-Factory.Back(up)));mark.Peek(g,-16,18);}
   else if(up>.45f)for(int i=0;i<2;i++){var one=g.Save();g.TranslateTransform(i==0?-36:66,i==0?58:120);mark.Hand(g,i,right.Down?(Color?)Color.FromArgb(168,30,51):null);g.Restore(one);}
   g.Restore(state);
 }
 // Small steps below the factory, or the big ones with their words.
 void arrange(bool small){
   top=small?394:StepTop;gap=small?44:StepGap;
   for(int i=0;i<3;i++){titles[i].Top=px(top+i*gap+(small?5:0));texts[i].Visible=!small;}
   note.Visible=!small;Invalidate();
 }
 // A click or a key while it is writing goes straight to the steps.
 void skip(){if(!intro)return;intro=false;mark.Now=mark.Still;mark.Invalidate();shown=1;show();ActiveControl=right.Enabled?(Control)right:null;}
 protected override bool ProcessCmdKey(ref Message m,Keys key){
   if(intro&&(key&Keys.Alt)==0){skip();return true;}
   return base.ProcessCmdKey(ref m,key);
 }
 protected override void OnHandleCreated(EventArgs e){base.OnHandleCreated(e);int dark=1;try{DwmSetWindowAttribute(Handle,20,ref dark,4);}catch(Exception){}}
 protected override void OnShown(EventArgs e){base.OnShown(e);clock.Restart();timer.Start();watch.Start();}
 protected override void OnFormClosing(FormClosingEventArgs e){if(page==Page.Working)e.Cancel=true;base.OnFormClosing(e);}   // never stop halfway through OBS files
 protected override void OnPaint(PaintEventArgs e){
   base.OnPaint(e);
   var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=TextRenderingHint.AntiAlias;
   using(var font=hand(19))using(var middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})
   for(int i=0;i<3;i++){
     string m=marks[i];
     if(step(i)<=0||String.IsNullOrEmpty(m)||titles[i].Text=="")continue;
     float x=px(32),y=px(top+i*gap),n=px(38);
     bool ok=m=="ok",later=m=="later";
     using(var pen=new Pen(blend(ok||later?Color.FromArgb(82,82,82):Glow,step(i)),1.7f*k){StartCap=LineCap.Round,EndCap=LineCap.Round})
     using(var tickPen=new Pen(blend(Glow,step(i)),2.8f*k){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round})
     using(var ink=new SolidBrush(blend(later?Color.FromArgb(125,125,125):Ink,step(i)))){
       // Not quite closed and not quite round, like a circle drawn by hand.
       var c=new PointF[14];
       for(int p=0;p<c.Length;p++){double a=(-80+i*35+p*29)*Math.PI/180,r=n/2*(1+.05*Math.Sin(a*2+i)-p*.006);c[p]=new PointF((float)(x+n/2+r*Math.Cos(a)),(float)(y+n/2+r*Math.Sin(a)));}
       g.DrawCurve(pen,c,.5f);
       if(ok){if(inked[i]>0)g.DrawLines(tickPen,tickLine(x,y,n,inked[i]));}
       else g.DrawString(m=="!"?"!":(i+1).ToString(),font,ink,new RectangleF(x,y+2*k,n,n),middle);
     }
   }
   if(Factoring){
     var state=g.Save();g.TranslateTransform(px(39),px(168));g.ScaleTransform(.7f*k,.7f*k);
     using(var font=new Font(fonts.Families[0],36,FontStyle.Regular,GraphicsUnit.Pixel))Factory.Draw(g,filled,mark,font);
     g.Restore(state);
   }else if(page==Page.Working&&shown>0)line(g);
   peeker(g,false);peeker(g,true);
   if(party<1)cheer(g);
 }
 // The tick, up to where the pen is now.
 static PointF[] tickLine(float x,float y,float n,float part){
   using(var p=new GraphicsPath()){
     p.AddCurve(new[]{new PointF(x+n*.27f,y+n*.53f),new PointF(x+n*.44f,y+n*.72f),new PointF(x+n*.84f,y+n*.16f)},.12f);p.Flatten(null,.1f);
     var all=p.PathPoints;Func<int,double> far=i=>Math.Sqrt(Math.Pow(all[i].X-all[i-1].X,2)+Math.Pow(all[i].Y-all[i-1].Y,2));
     double left=part*Enumerable.Range(1,all.Length-1).Sum(far);var line=new List<PointF>{all[0]};
     for(int i=1;i<all.Length&&left>0;i++){double d=far(i);float t=d==0?1:(float)Math.Min(1,left/d);line.Add(new PointF(all[i-1].X+(all[i].X-all[i-1].X)*t,all[i-1].Y+(all[i].Y-all[i-1].Y)*t));left-=d;}
     return line.ToArray();
   }
 }
 // Seven short strokes jump away from the name: Obimo is ready.
 static readonly float[][] Cheers={new[]{60f,92,22,82},new[]{74f,50,44,24},new[]{128f,10,118,-18},new[]{300f,8,300,-22},new[]{470f,10,484,-18},new[]{524f,58,556,34},new[]{540f,100,580,94}};
 void cheer(Graphics g){
   var state=g.Save();g.TranslateTransform(px(51.6),px(16.4));g.ScaleTransform(.728f*k,.728f*k);
   float head=Math.Min(1,party*1.56f),tail=Math.Max(0,party*1.56f-.56f);
   for(int i=0;i<Cheers.Length;i++)using(var pen=new Pen(i%2==0?Glow:Color.FromArgb(143,227,212),7){StartCap=LineCap.Round,EndCap=LineCap.Round}){
     var c=Cheers[i];if(head-tail>.02f)g.DrawLine(pen,c[0]+(c[2]-c[0])*tail,c[1]+(c[3]-c[1])*tail,c[0]+(c[2]-c[0])*head,c[1]+(c[3]-c[1])*head);
   }
   g.Restore(state);
 }
 // The progress line for Remove is drawn by hand too, and Peek rides on its end.
 void line(Graphics g){
   float from=px(34),to=px(506),y=px(Low+30),end=from+(to-from)*filled;
   Func<float,PointF> at=x=>new PointF(x,y+(float)(Math.Sin(x/k/23)*1.6+Math.Sin(x/k/9.5)*.7)*k);
   Action<float,float,Color,float> draw=(a,b,color,wide)=>{
     if(b-a<k)return;
     var p=new List<PointF>();for(float x=a;x<b;x+=5*k)p.Add(at(x));p.Add(at(b));
     using(var pen=new Pen(blend(color,step(2)),wide*k){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round})g.DrawLines(pen,p.ToArray());
   };
   draw(from,to,Color.FromArgb(58,58,58),3);draw(from,end,Glow,5);
   mark.Head(g,end,at(end).Y-px(3),px(40));
 }

 Setup(bool wantsRemove=false){
   using(var screen=Graphics.FromHwnd(IntPtr.Zero))k=Zoom>0?Zoom:screen.DpiX/96;
   loadFont();
   Text="Obimo Setup";BackColor=Back;ForeColor=Ink;StartPosition=FormStartPosition.CenterScreen;FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;
   AutoScaleMode=AutoScaleMode.None;ClientSize=new Size(px(540),px(566));DoubleBuffered=true;
   try{Icon=Icon.ExtractAssociatedIcon(Mine);}catch(Exception){}
   mark=new Mark(px(300)){Left=px(120),Top=px(28)};mark.Click+=(s,e)=>skip();Controls.Add(mark);Click+=(s,e)=>skip();
   born=mark.End;
   lead=label(24,130,492,34,20);lead.TextAlign=ContentAlignment.MiddleCenter;
   for(int i=0;i<3;i++){titles[i]=label(84,StepTop+i*StepGap,432,27,20);texts[i]=label(84,StepTop+27+i*StepGap,432,48,17);}
   note=label(84,StepTop+2*StepGap+76,310,42,15);   // Peek comes up on the right of it
   choices=new Pick{Left=px(88),Top=px(StepTop+2*StepGap+31),Width=px(420),Font=new Font("Segoe UI",14*k,GraphicsUnit.Pixel),DropDownStyle=ComboBoxStyle.DropDownList,FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(28,28,28),ForeColor=Ink,DrawMode=DrawMode.OwnerDrawFixed,ItemHeight=px(26),Visible=false,AccessibleName="Your scenes"};
   choices.DrawItem+=(s,e)=>{
     bool chosen=(e.State&DrawItemState.Selected)!=0&&(e.State&DrawItemState.ComboBoxEdit)==0;
     using(var fill=new SolidBrush(chosen?Color.FromArgb(64,64,64):Color.FromArgb(28,28,28)))e.Graphics.FillRectangle(fill,e.Bounds);
     if(e.Index>=0)TextRenderer.DrawText(e.Graphics,(string)choices.Items[e.Index],choices.Font,new Rectangle(e.Bounds.X+px(6),e.Bounds.Y,e.Bounds.Width-px(6),e.Bounds.Height),choices.Enabled?Ink:Soft,TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix);
   };
   Controls.Add(choices);choices.BringToFront();   // over the empty text of step 3
   left=button(84,164,false);right=button(262,250,true);AcceptButton=right;
   Action<Graphics,bool> onButton=(g,hold)=>{var state=g.Save();g.TranslateTransform(-right.Left,-right.Top);peeker(g,hold);g.Restore(state);};
   right.Behind=g=>onButton(g,false);right.Front=g=>onButton(g,true);
   right.Moved=()=>{if(seat>.5f)Invalidate(new Rectangle(right.Right-px(110),right.Top-px(72),px(116),px(76)));};      // Peek moves with the button
   left.Click+=(s,e)=>{if(onLeft!=null)onLeft();};right.Click+=(s,e)=>{if(onRight!=null)onRight();};
   timer.Tick+=(s,e)=>tick();watch.Tick+=(s,e)=>look();
   FormClosed+=(s,e)=>{timer.Stop();watch.Stop();};
   page=wantsRemove&&File.Exists(Marker)?Page.Ask:Page.Ready;look();
 }
 // Runs all the time: install, open or close OBS, and the window follows by itself.
 void look(){
   if(page==Page.Working||page==Page.Done||page==Page.Removed||page==Page.Problem)return;
   try{
     Page next=page;int version=0;bool open=false;
     if(page!=Page.Ask){
       Obs=Find();
       if(!File.Exists(Obs))next=Page.NoObs;
       else if((version=ObsVersion())<OldestObs)next=Page.OldObs;
       else if(!File.Exists(Ini)||!Directory.Exists(Scenes))next=Page.FirstRun;
       else next=Page.Ready;
     }
     open=Open();if(!open)hiding=false;
     string now=next+" "+version+" "+open+" "+hiding+" "+Installed();
     if(now==seen)return;
     seen=now;page=next;fill(version,open);
   }catch(Exception e){fail(e.Message);}
 }
 void again(){page=Page.Ready;seen="";removing=false;look();}
 void fresh(){                           // write the new words in, softly
   if(!intro){born=clock.ElapsedMilliseconds;span=260;shown=0;timer.Start();}
   show();
 }
 void close(){if(closeQuit==null?!closeObs():!closeQuit()){hiding=true;look();}}
 static Func<bool> closeQuit=null;
 void help(){start(Discord,null);}
 void start(string file,string args){try{Launch(file,args);}catch(Exception e){fail(e.Message);}}
 void fill(int version,bool open){
   choices.Items.Clear();note.Text="";
   string has=Installed();bool here=has!=null;
   linked=here?fileFor(read(Marker).Trim()):null;
   Action askRemove=()=>{page=Page.Ask;seen="";look();};
   string closeText=hiding?"OBS hides near the clock. Right-click its small icon there and choose Exit.":"Stop your recording or stream first. Then press Close OBS.";
   if(page==Page.NoObs){
     lead.Text="First you need OBS. It is free.";
     say(0,"now","Get OBS","Download it from obsproject.com and install it.");
     say(1,"later","Open OBS once","Obimo lives inside OBS.");
     say(2,"later","Install Obimo","Keep this window open. It goes on by itself.");
     offer(here?"Remove Obimo":null,here?askRemove:null,"Get OBS",()=>start(GetObs,null));
   }else if(page==Page.OldObs){
     lead.Text="Your OBS is a little too old.";
     say(0,"now","Update OBS","You have OBS "+version+". Obimo needs "+OldestObs+" or newer, and "+TestedObs+" is best.");
     say(1,"later","Close OBS","");
     say(2,"later","Install Obimo","Keep this window open. It goes on by itself.");
     offer(here?"Remove Obimo":null,here?askRemove:null,"Get the new OBS",()=>start(GetObs,null));
   }else if(page==Page.FirstRun){
     lead.Text="Almost there.";
     say(0,"ok","OBS "+version+" is here","");
     say(1,"now","Open OBS once",open?"Good. Answer its first questions, or press Cancel.":"It has to finish its own first setup.");
     say(2,"later","Install Obimo","Keep this window open. It goes on by itself.");
     offer(null,null,"Open OBS",open?(Action)null:()=>start(Obs,""));
   }else if(page==Page.Ready){
     lead.Text=here?"Welcome back!":"Make your webcam look good in OBS.";
     string tested=version==TestedObs?"":"You have OBS "+version+". Obimo is tested with "+TestedObs+", so some things may not work.";
     if(here)say(0,"ok",has==""?"Obimo is installed":"Obimo "+has+" is installed",tested);
     else say(0,"ok","OBS "+version+" is here",tested==""?"That is the best one for Obimo.":"Obimo is tested with OBS "+TestedObs+", so some things may not work.");
     bool same=has==Version;
     string go=here?(same?"Install again":"Update Obimo"):"Install Obimo";
     if(open){
       say(1,"now","Close OBS",closeText);
       say(2,"later",go,here?"You keep your scenes and presets.":"Your scenes stay as they are.");
     }else{
       say(1,"ok","OBS is closed","Keep it closed until Obimo is ready.");
       if(here)say(2,"now",same?"You have the newest one":"Update to "+Version,same?"Install it again if something is wrong. You keep your scenes and presets.":"You keep your scenes and presets.");
       else{
         var name=iniField(read(Ini),"SceneCollectionFile");current=null;
         if(!String.IsNullOrWhiteSpace(name)&&File.Exists(fileFor(name))&&compatible(read(fileFor(name))))current=fileFor(name);
         if(current!=null)choices.Items.Add("My scenes now:  "+title(read(current)));
         choices.Items.Add("A new, empty set of scenes");choices.SelectedIndex=0;
         say(2,"now",current==null?"Obimo gets its own set of scenes":"Choose your scenes","");
         note.Text="Also turns on OBS remote control, with a password.";
       }
     }
     offer(here?"Remove":null,here?askRemove:null,open?"Close OBS":go,open?(Action)close:()=>run(false));
   }else if(page==Page.Ask){
     lead.Text="Remove Obimo?";
     say(0,"","This goes away","The Obimo plugin and its backgrounds.");
     say(1,"ok","This stays","Your scenes, your recordings and OBS itself.");
     var on=!open&&File.Exists(linked)?studioOn(read(linked)):new List<string>();
     if(open)say(2,"now","Close OBS first",closeText);
     else if(on.Count>0)say(2,"!","Obimo is still on in "+(on.Count==1?"a scene":on.Count+" scenes"),"Your own cameras stay hidden there. Better: open OBS, switch Obimo off, then come back.");
     else say(2,"","","");
     offer(open?"Close OBS":"Remove",open?(Action)close:()=>run(true),"Keep Obimo",again);
   }
   fresh();
 }
 void fail(string text){
   arrange(false);problem=text;page=Page.Problem;choices.Items.Clear();note.Text="";
   lead.Text="That did not work.";
   say(0,"!","What happened",text);
   say(1,"","Nothing is lost","Your scenes are as they were before.");
   say(2,"","Still stuck?","Press Get help and tell us what it says here.");
   offer("Get help",help,"Try again",again);fresh();
 }
 void run(bool uninstall){
   string path=linked??(current!=null&&choices.SelectedIndex==0?current:null);
   removing=uninstall;page=Page.Working;choices.Items.Clear();note.Text="";
   Phase=0;Part=0;filled=0;failure=null;
   lead.Text=uninstall?"Removing Obimo...":"Putting Obimo into OBS...";
   offer(null,null,null,null);arrange(!uninstall);phase(0);fresh();timer.Start();
   work=new System.Threading.Thread(()=>{
     try{madeIn=install(path??newFile(),uninstall);listed(uninstall);}catch(Exception e){failure=e;}
   });
   work.IsBackground=false;work.Start();
 }
 int told=-1;
 void phase(int n){
   told=n;
   string[] doing=removing?new[]{"Take out the plugin","Give OBS its settings back","Delete the Obimo files"}:new[]{"Copy the files","Add the plugin to OBS","Connect it to OBS"};
   for(int i=0;i<3;i++)say(i,i<n?"ok":i==n?"now":"later",doing[i],"");
 }
 void working(float passed){
   bool over=!work.IsAlive;
   if(over&&failure!=null){fail(failure.Message);return;}
   float goal=over?1:(Phase+Math.Min(1,Part))/3;
   filled=Math.Min(goal,filled+passed/(removing?1400:4600));     // calm enough to follow. Installing takes a few seconds, so people can watch Peek
   int now=removing?Math.Min(3,(int)(filled*3+.001f)):Factory.Ready.Count(r=>filled>=r);
   if(now!=told){phase(now);show();}else Invalidate(removing?new Rectangle(0,px(Low-16),Width,px(70)):new Rectangle(0,px(166),Width,px(226)));
   if(over&&filled>=1)finished();
 }
 void finished(){
   arrange(false);
   if(removing){
     page=Page.Removed;lead.Text="Obimo is removed.";
     say(0,"ok","Your scenes and recordings are still there","");
     say(1,"","Want it back?","Run Obimo Setup again.");
     say(2,"","Something not right?","Tell us on Discord. It helps a lot.");
     offer("Tell us",help,"Done",Close);
   }else{
     page=Page.Done;party=0;lead.Text="Obimo is ready!";Hear("ready");
     say(0,"1","Open OBS","Can't see Obimo? Click Docks > Obimo in the menu.");
     say(1,"2","Choose your camera and screen","Then press Set up Studio.");
     say(2,"3","Pick a layout and record","Your scenes: "+madeIn);
     offer("Get help",help,"Open OBS",()=>{
       if(!Open())start(Obs,"--collection \""+madeIn.Replace("\"","\\\"")+"\"");
       if(page==Page.Done)Close();
     });
   }
   fresh();
 }
 static float Zoom=0;
 // Windows cannot delete a running file, so Remove from Settings > Apps works from a copy.
 static bool moved(string[] args){
   if(!Mine.Equals(Kept,StringComparison.OrdinalIgnoreCase))return false;
   string copy=Path.Combine(Path.GetTempPath(),"Obimo-Remove.exe");
   File.Copy(Mine,copy,true);Process.Start(new ProcessStartInfo(copy,"/remove"){UseShellExecute=false});return true;
 }
 [STAThread] static int Main(string[] args){
    string wish=args.Length==1?args[0]:"";bool test=wish=="/selftest";
    try{
       if(test)return check();
#if CHECK
       if(args.Length==2&&args[0]=="/flow")return flow(args[1]);
#endif
       if(wish=="/install-new"){
         if(File.Exists(Marker)||!File.Exists(Ini)||!Directory.Exists(Scenes)||!File.Exists(Obs)||running())return 6;
         install(newFile(),false);listed(false);return 0;
       }
       if(wish=="/remove"&&moved(args))return 0;
       SetProcessDPIAware();Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
       bool first;
       using(new System.Threading.Mutex(true,"Obimo-Setup",out first)){
         if(!first){MessageBox.Show("Obimo Setup is already open.","Obimo Setup");return 0;}
         Application.Run(new Setup(wish=="/remove"));
       }
       return 0;
    }catch(Exception e){if(test||args.Length>0&&args[0]=="/flow")Console.Error.WriteLine(e);else MessageBox.Show(e.Message,"Obimo Setup");return 1;}
 }
}

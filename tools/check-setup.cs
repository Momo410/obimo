// The whole installer, clicked through on a made-up OBS in a temporary folder. Only built by build.ps1 -Check.
using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Reflection;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Collections.Generic;
using Microsoft.Win32;
partial class Setup {
 [System.Runtime.InteropServices.DllImport("dwmapi.dll")] static extern int DwmFlush();
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window,IntPtr dc,int flags);
 static void must(bool ok,string what){if(!ok)throw new Exception(what);}
 static void until(Func<bool> ready,string what){
   var stop=DateTime.Now.AddSeconds(12);
   while(!ready()){if(DateTime.Now>stop)throw new Exception("Waited too long: "+what);Application.DoEvents();System.Threading.Thread.Sleep(5);}
 }
 // Every word has to fit in its place. Then keep a picture of the window.
 static void picture(Setup f,string to){
   until(()=>f.page==Page.Working||f.shown>=1&&f.party>=1&&f.seat==(f.Waiting?1:0)&&f.right.Still&&!f.marks.Where((m,i)=>m=="ok"&&f.inked[i]<1).Any(),"the words of "+to);
   using(var g=f.CreateGraphics())foreach(var l in f.Controls.OfType<Words>()){
     if(l.Text=="")continue;
     var need=g.MeasureString(l.Text,l.Font,l.Width);
     must(need.Height<=l.Height+3*k,"Too long in "+Path.GetFileName(to)+": "+l.Text);
   }
   foreach(var b in new[]{f.left,f.right})if(b.Text!="")using(var g=f.CreateGraphics())must(g.MeasureString(b.Text,b.Font).Width<b.Width-px(16),"Button too small: "+b.Text);
   if(f.choices.Visible)must(f.choices.Bottom<=f.note.Top&&f.texts[2].Bottom<=f.note.Top,"Something covers the note");
   // The real window, with its list. Windows shows it a little late, so wait until it is what the window paints: nothing old may stay.
   var stop=DateTime.Now.AddSeconds(4);
   using(var image=new Bitmap(f.Width,f.Height))using(var want=new Bitmap(f.Width,f.Height)){
     for(;;){
       f.Refresh();for(int i=0;i<3;i++){Application.DoEvents();DwmFlush();}
       using(var g=Graphics.FromImage(image)){var dc=g.GetHdc();PrintWindow(f.Handle,dc,2);g.ReleaseHdc(dc);}
       f.DrawToBitmap(want,new Rectangle(0,0,f.Width,f.Height));
       int far=0,all=0,edge=(f.Width-f.ClientSize.Width)/2,bar=f.Height-f.ClientSize.Height-edge;
       var list=f.choices.Visible?f.choices.Bounds:Rectangle.Empty;
       for(int y=4;y<f.ClientSize.Height-4;y+=3)for(int x=4;x<f.ClientSize.Width-4;x+=3){
         if(list.Contains(x,y))continue;
         all++;if(Math.Abs(image.GetPixel(x+edge,y+bar).G-want.GetPixel(x+edge,y+bar).G)>60)far++;
       }
       if(far*400<all||f.page==Page.Working&&far*40<all)break;
       must(DateTime.Now<stop,"The window does not show what it should: "+Path.GetFileName(to)+", "+far+" of "+all);
     }
     image.Save(to+".png",ImageFormat.Png);}
 }
 static int flow(string to){
   Directory.CreateDirectory(to);
   string root=Path.Combine(Path.GetTempPath(),"Obimo-Flow-"+Guid.NewGuid().ToString("N"));
   cfg=Path.Combine(root,"obs-studio");AppKey=@"Software\Obimo-Check-"+Guid.NewGuid().ToString("N");
   Directory.CreateDirectory(root);string fake=Path.Combine(root,"obs64.exe");int version=30;bool open=false,tray=false;var opened=new List<string>();var heard=new List<string>();
   foreach(string sound in new[]{"press","release","ready"})using(var s=Assembly.GetExecutingAssembly().GetManifestResourceStream(sound)){must(s!=null,"The sound "+sound+" is in the file");new System.Media.SoundPlayer(s).Load();}
   Hear=heard.Add;
   Find=()=>fake;Open=()=>open;ObsVersion=()=>version;Launch=(file,args)=>opened.Add(file+" "+args);
   closeQuit=()=>{if(tray)return false;open=false;return true;};
   Application.EnableVisualStyles();
   float.TryParse(Environment.GetEnvironmentVariable("OBIMO_ZOOM"),out Zoom);   // bigger pictures, for the website
   Func<bool,Setup> show=ask=>{var w=new Setup(ask){StartPosition=FormStartPosition.Manual,Location=new Point(-6000,0),ShowInTaskbar=false};w.Show();return w;};
   int n=0;Action<Setup,string> keep=(w,name)=>picture(w,Path.Combine(to,(++n).ToString("00")+"-"+name));
   try{
     // 1. From a PC without OBS to a finished install, in one window that follows by itself.
     var f=show(false);until(()=>f.shown>=1,"the name to be written");
     must(f.page==Page.NoObs,"No OBS");keep(f,"no-obs");
     f.right.PerformClick();must(opened.Last().StartsWith(GetObs),"Get OBS opens its site");
     File.WriteAllText(fake,"");until(()=>f.page==Page.OldObs,"old OBS seen");keep(f,"old-obs");
     version=33;until(()=>f.page==Page.FirstRun,"first run seen");keep(f,"open-once");
     f.right.PerformClick();must(opened.Last().StartsWith(fake),"Open OBS starts OBS");
     Directory.CreateDirectory(Scenes);open=true;
     File.WriteAllText(Ini,"[Basic]\r\nSceneCollectionFile=Mine\r\n",utf);
     string mine="{\"name\":\"Mine\",\"sources\":[{\"settings\":{\"gain\":1.23456000}}],\"modules\":{}}";File.WriteAllText(fileFor("Mine"),mine,utf);
     until(()=>f.page==Page.Ready,"ready seen");keep(f,"close-obs");must(f.right.Text=="Close OBS","Asks to close OBS");
     tray=true;f.right.PerformClick();must(f.texts[1].Text.Contains("near the clock"),"Explains the small icon");keep(f,"close-obs-tray");
     tray=false;f.right.PerformClick();until(()=>f.right.Text=="Install Obimo","OBS closed seen");keep(f,"install");
     must(f.choices.Visible&&f.choices.Items.Count==2,"Two kinds of scenes");
     heard.Clear();must(f.right.Drop==0,"The button is up");f.right.Press(true);until(()=>f.right.Still,"the button to sink");must(f.right.Drop>=px(3),"It sinks when pressed");keep(f,"pressed");f.right.Press(false);until(()=>f.right.Still,"the button to spring back");must(f.right.Drop==0,"And springs back");must(String.Join(" ",heard)=="press release","A click has two halves");
     f.right.PerformClick();must(f.page==Page.Working,"Working");until(()=>f.filled>.26f,"progress");keep(f,"working");must(f.mark.Out==1&&!f.texts[0].Visible&&!f.right.Visible&&!f.left.Visible,"Peek is at work, without buttons");until(()=>f.filled>.66f,"more progress");keep(f,"working-2");
     f.Close();must(!f.IsDisposed,"Cannot be closed halfway");
     until(()=>f.page==Page.Done,"done");must(heard.Last()=="ready","It sounds when Obimo is ready");keep(f,"done");
     must(read(Ini).Contains(Id)&&read(fileFor("Mine")).Contains("obimo.lua")&&read(fileFor("Mine")).Contains("1.23456000"),"Dock and scripts are in");
     must(File.Exists(Path.Combine(Folder,@"plates\Iris.mp4"))&&File.Exists(Kept),"Files are in");
     using(var key=Registry.CurrentUser.OpenSubKey(AppKey))must(key!=null&&(string)key.GetValue("DisplayVersion")==Version&&((string)key.GetValue("UninstallString")).EndsWith("/remove"),"Listed in Windows");
     f.left.PerformClick();must(opened.Last().StartsWith(Discord),"Get help opens Discord");
     f.right.PerformClick();must(opened.Last()==fake+" --collection \"Mine\""&&f.IsDisposed,"Open OBS with these scenes");
     // 2. Update from an older one, and the newest one again.
     string page=Path.Combine(Folder,"obimo.html");File.WriteAllText(page,read(page).Replace("const VERSION = \""+Version,"const VERSION = \"6.2.0"),utf);
     f=show(false);f.skip();must(f.right.Text=="Update Obimo"&&f.titles[0].Text.Contains("6.2.0"),"Offers the update");keep(f,"update");
     f.right.PerformClick();until(()=>f.page==Page.Done,"updated");must(Installed()==Version,"Updated");f.Close();
     version=32;f=show(false);f.skip();must(f.right.Text=="Install again","Newest one");keep(f,"again-obs-32");version=33;f.Close();
     // 3. OBS opens in the last moment: nothing changes, and Try again goes back.
     string before=read(Ini);f=show(false);f.skip();open=true;f.run(false);until(()=>f.page==Page.Problem,"problem");keep(f,"problem");must(read(Ini)==before,"Nothing changed");
     open=false;f.right.PerformClick();must(f.page==Page.Ready,"Try again");f.Close();
     // 4. Remove, from the window or from Windows Settings.
     string on=read(fileFor("Mine"));
     File.WriteAllText(fileFor("Mine"),on.Replace("\"sources\":[","\"sources\":[{\"id\":\"scene\",\"name\":\"Live\",\"settings\":{\"items\":[{\"name\":\"Studio: Layout\",\"visible\":true}]}},"),utf);
     f=show(true);f.skip();must(f.page==Page.Ask&&f.marks[2]=="!","Warns when Obimo is on");keep(f,"remove-still-on");f.right.PerformClick();must(f.page==Page.Ready,"Keep Obimo");f.Close();
     File.WriteAllText(fileFor("Mine"),on,utf);
     f=show(false);f.skip();f.left.PerformClick();until(()=>f.page==Page.Ask,"asks");keep(f,"remove");
     f.left.PerformClick();until(()=>f.page==Page.Removed,"removed");keep(f,"removed");f.right.PerformClick();
     must(!read(Ini).Contains(Id)&&!read(fileFor("Mine")).Contains("obimo.lua")&&read(fileFor("Mine")).Contains("1.23456000"),"Taken out again");
     must(!Directory.Exists(Folder)||!Directory.EnumerateFiles(Folder,"*",SearchOption.AllDirectories).Any(),"No files left behind");
     using(var key=Registry.CurrentUser.OpenSubKey(AppKey))must(key==null,"Not listed any more");
     // 5. The same first screens on a sharp display.
     Zoom=1.5f;f=show(false);f.skip();keep(f,"install-150");f.Close();
   }finally{Registry.CurrentUser.DeleteSubKeyTree(AppKey,false);try{Directory.Delete(root,true);}catch(Exception){}}
   return 0;
 }
}

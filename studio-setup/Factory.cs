// SPDX-License-Identifier: GPL-2.0-or-later
// Peek at work, while Setup puts Obimo into OBS: three parts come out of the chute, Peek checks each one, and the belt
// carries them into OBS. The same drawing as on the website (Factory.astro and setup.js there), 660 x 300 units.
using System;
using System.Linq;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Collections.Generic;
using System.Globalization;
using System.Text.RegularExpressions;

partial class Setup {
 static class Factory {
   const float Step=.23f,From=.06f,Far=260,Mid=330;
   static readonly Color Dark=Color.FromArgb(27,27,27),Grey=Color.FromArgb(143,143,143),Mint=Color.FromArgb(143,227,212),Paper=Color.FromArgb(246,247,249),Night=Color.FromArgb(23,25,29);
   static float cut(float v,float a,float b){return Math.Max(0,Math.Min(1,(v-a)/(b-a)));}
   static float soft(float t){return t*t*(3-2*t);}
   static float hop(float t){return (float)Math.Sin(Math.PI*t);}
   public static float Back(float t){return 1+2.4f*(t-1)*(t-1)*(t-1)+1.4f*(t-1)*(t-1);}      // goes a little too far, then settles
   // The part of SVG path writing that these shapes use: M L H V C Z, big and small.
   static GraphicsPath path(string d){
     var p=new GraphicsPath();float x=0,y=0,sx=0,sy=0;
     foreach(Match m in Regex.Matches(d,"([a-zA-Z])([^a-zA-Z]*)")){
       char c=m.Groups[1].Value[0],up=Char.ToUpper(c);bool more=Char.IsLower(c);
       var n=Regex.Matches(m.Groups[2].Value,@"-?(\d+\.?\d*|\.\d+)").Cast<Match>().Select(v=>Single.Parse(v.Value,CultureInfo.InvariantCulture)).ToArray();
       if(up=='Z'){p.CloseFigure();x=sx;y=sy;continue;}
       int size=up=='C'?6:up=='H'||up=='V'?1:2;
       for(int i=0;i+size<=n.Length;i+=size){
         float ox=more?x:0,oy=more?y:0;
         if(up=='C'){p.AddBezier(x,y,ox+n[i],oy+n[i+1],ox+n[i+2],oy+n[i+3],ox+n[i+4],oy+n[i+5]);x=ox+n[i+4];y=oy+n[i+5];continue;}
         float nx=up=='V'?x:ox+n[i],ny=up=='H'?y:up=='V'?oy+n[i]:oy+n[i+1];
         if(up=='M'&&i==0){p.StartFigure();sx=nx;sy=ny;}else p.AddLine(x,y,nx,ny);
         x=nx;y=ny;
       }
     }
     return p;
   }
   static GraphicsPath box(float x,float y,float w,float h,float r){
     var p=new GraphicsPath();r*=2;p.AddArc(x,y,r,r,180,90);p.AddArc(x+w-r,y,r,r,270,90);p.AddArc(x+w-r,y+h-r,r,r,0,90);p.AddArc(x,y+h-r,r,r,90,90);p.CloseFigure();return p;
   }
   static readonly GraphicsPath[] parts={path("M20 13h17l8 8v24H20zM37 13v8h8M26 28h13M26 35h13"),path("M12 16h40v28H12zM40 16v28M18 23h16M18 30h11"),path("M24 12v9M40 12v9M18 21h28v7c0 8-5 13-14 13s-14-5-14-13z".Replace("s-14-5-14-13","c-9 0-14-5-14-13")+"M32 41v6")};
   static readonly GraphicsPath hat=path("M296 398C290 292 362 238 462 236c102-2 174 52 176 150z"),brim=path("M244 412C370 372 560 366 690 396"),shine=path("M352 326c14-26 36-40 62-46"),
     chute=path("M28 28H112L100 116H40Z"),lines=path("M46 46H94M49 64H91"),machine=path("M524 92C566 87 610 87 650 91 654 140 654 200 650 258 610 262 566 262 524 258 520 200 520 140 524 92Z"),
     belt=box(26,214,608,40,20),tick=path("M51 6c3 2 4 4 6 7 2-6 5-10 9-14"),part=box(0,0,64,58,11);
   static void fill(Graphics g,Color c,GraphicsPath p){using(var b=new SolidBrush(c))g.FillPath(b,p);}
   static void dot(Graphics g,Color c,float x,float y,float r){using(var b=new SolidBrush(c))g.FillEllipse(b,x-r,y-r,2*r,2*r);}
   static Pen pen(Color c,float wide){return new Pen(c,wide){StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round};}
   static void draw(Graphics g,Color c,float wide,GraphicsPath p){using(var a=pen(c,wide))g.DrawPath(a,p);}
   static void wheel(Graphics g,float x,float y,float turn,float r,int teeth){
     var s=g.Save();g.TranslateTransform(x,y);g.RotateTransform(turn);
     using(var thin=pen(Grey,teeth>0?4:3))using(var thick=pen(Grey,7)){
       if(teeth==0)dot(g,Setup.Back,0,0,r);
       g.DrawEllipse(thin,-r,-r,2*r,2*r);
       if(teeth==0){g.DrawLine(thin,-7,0,7,0);g.DrawLine(thin,0,-7,0,7);}
       else{g.DrawEllipse(thin,-r/4,-r/4,r/2,r/2);for(int i=0;i<teeth;i++){double a=i*2*Math.PI/teeth;float c=(float)Math.Cos(a),d=(float)Math.Sin(a);g.DrawLine(thick,c*(r+2),d*(r+2),c*(r+9),d*(r+9));}}
     }
     g.Restore(s);
   }
   // t goes from 0 to 1. The belt makes four steps; after each one Peek checks a part, and OBS takes one in.
   public static void Draw(Graphics g,float t,Mark mark,Font font){
     float went=0,press=0,gulp=0;
     for(int j=0;j<4;j++){
       float a=From+j*Step;went+=soft(cut(t,a,a+.13f));
       if(j<3)press+=hop(cut(t,a+.13f,a+Step));
       if(j>0)gulp+=hop(cut(t,a+.11f,a+.2f));
     }
     float way=went*Far,up=Back(cut(t,0,.07f)),next=Mid;bool any=false;
     var at=new float[3];var drop=new float[3];
     for(int i=0;i<3;i++){
       at[i]=70+way-i*Far;drop[i]=cut(t,From+i*Step-.09f,From+i*Step-.01f);
       if(at[i]>60&&at[i]<520&&drop[i]>0&&(!any||Math.Abs(at[i]-Mid)<Math.Abs(next-Mid))){next=at[i];any=true;}
     }
     float lean=(next-Mid)/Far;
     wheel(g,560,66-gulp*6,way*.9f,17,8);wheel(g,605,52-gulp*6,way*-1.17f,12,8);
     if(gulp>.02f){float s=.6f+gulp*.6f,x=632,y=74-gulp*34;var puff=Color.FromArgb((int)(204*Math.Min(1,gulp)),58,58,58);dot(g,puff,x,y,9*s);dot(g,puff,x+17*s,y-10*s,7*s);dot(g,puff,x+6*s,y-22*s,5*s);}
     // Peek stands behind the belt.
     var state=g.Save();g.SetClip(new RectangleF(0,-60,660,276),CombineMode.Intersect);
     g.TranslateTransform(330-459*.27f+lean*8,-22+170*(1-up)+press*12);g.ScaleTransform(.27f,.27f*(1-press*.05f));
     mark.Peek(g,lean*24,10+press*12);
     g.TranslateTransform(0,-36);fill(g,Mint,hat);draw(g,Mint,36,brim);draw(g,Color.FromArgb(190,255,255,255),18,shine);
     g.Restore(state);
     fill(g,Dark,belt);draw(g,Grey,3.5f,belt);
     using(var teeth=new Pen(Grey,3))for(float x=46+way%26;x<614;x+=26){g.DrawLine(teeth,x,210,x,218);float b=660-x;g.DrawLine(teeth,b,250,b,258);}
     foreach(float x in new[]{60f,195,330,465,600})wheel(g,x,234,way*57.3f/20,11,0);
     using(var leg=pen(Grey,4)){g.DrawLine(leg,110,257,100,292);g.DrawLine(leg,550,257,560,292);}
     for(int i=0;i<3;i++){
       if(drop[i]<=0||at[i]>=610)continue;
       float mid=Math.Abs(at[i]-Mid)<2?press:0,y=157-(1-drop[i]*drop[i])*100-7*hop(cut(t,From+i*Step-.02f,From+i*Step+.02f));
       state=g.Save();g.TranslateTransform(at[i]-32*(1+mid*.1f),y+8*mid);g.ScaleTransform(1+mid*.1f,1-mid*.14f);
       fill(g,Paper,part);draw(g,Night,2,part);draw(g,Night,3,parts[i]);
       float seal=Math.Max(0,cut(t,From+i*Step+.17f,From+i*Step+.21f));
       if(seal>0){seal=Back(seal);g.TranslateTransform(58,6);g.ScaleTransform(Math.Max(.01f,seal),Math.Max(.01f,seal));g.TranslateTransform(-58,-6);dot(g,Glow,58,6,14);draw(g,Color.White,3.6f,tick);}
       g.Restore(state);
     }
     for(int i=0;i<2;i++){
       int side=i==0?-1:1;state=g.Save();
       g.TranslateTransform(330+side*(82-press*42)+lean*8,212+60*(1-up)-press*50+(press>.6f?(press-.6f)*20:0));g.RotateTransform(side*press*-16);g.ScaleTransform(.27f,.27f);
       g.TranslateTransform(i==0?-243:-648,i==0?-732:-670);if(up>.4f)mark.Hand(g,i,Color.FromArgb(179,29,53));g.Restore(state);
     }
     fill(g,Dark,chute);draw(g,Ink,3.5f,chute);draw(g,Color.FromArgb(90,90,90),3,lines);
     state=g.Save();g.TranslateTransform(587,262);g.ScaleTransform(1+gulp*.05f,1-gulp*.035f);g.TranslateTransform(-587,-262);
     fill(g,Dark,machine);draw(g,Ink,3.5f,machine);
     using(var ink=new SolidBrush(Ink))using(var middle=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})g.DrawString("OBS",font,ink,new RectangleF(524,116,126,50),middle);
     for(int i=0;i<3;i++)dot(g,t>=Ready[i]?Mint:Color.FromArgb(58,58,58),557+30*i,182,8);
     using(var gap=new Pen(Setup.Back,7))g.DrawLine(gap,524,206,524,256);
     g.Restore(state);
   }
   public static readonly float[] Ready={.52f,.75f,.98f};   // OBS has taken part 1, 2 and 3 in
 }
}

using System;
using System.Linq;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Text;
using System.Text.RegularExpressions;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using Accessibility;

internal static class StudioPanel {
    [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr hwnd, uint obj, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IAccessible acc);
    [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible root, int start, int count, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex=2)] object[] items, out int got);
    delegate bool EnumWindow(IntPtr h, IntPtr arg);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindow callback,IntPtr extra);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint processId);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int cap);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hwnd,EnumWindow callback,IntPtr extra);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int cap);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect rect);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    struct Rect {public int x,y,right,bottom;}
    static JavaScriptSerializer json=new JavaScriptSerializer();
    // Only this worker's STA calls Mark, and only after an actual operation.
    // A separate thread reports changes to its private supervisor pipe.
    static volatile int progress,stage;
    static void Mark(int nextStage=0) {
      if(nextStage!=0)stage=nextStage;
      progress++;
    }
    static readonly List<int> route=new List<int>();
    static string sentHint;
    static bool workerMode;
    const string HintKey="STUDIO_PANEL_VERIFIED_ROUTE";
    static string hint;
    // MainWindowHandle can point at the control center while it has focus.
    // Check only Studio's own top-level windows and prefer the last verified one.
    static List<IntPtr> StudioWindows(IntPtr preferred) {
      var ids=new HashSet<uint>();
      foreach (var p in Process.GetProcessesByName("直播伴侣")) using(p) {
        ids.Add((uint)p.Id);
      }
      var windows=new List<IntPtr>();
      EnumWindows(delegate(IntPtr h,IntPtr arg) {
        uint pid;
        GetWindowThreadProcessId(h,out pid);
        if(!ids.Contains(pid)||!IsWindowVisible(h)||IsIconic(h))return true;
        var title=new StringBuilder(64);
        if(GetWindowText(h,title,title.Capacity)>0 && title.ToString()=="直播伴侣"){
          if(h==preferred)windows.Insert(0,h);
          else windows.Add(h);
        }
        return true;
      },IntPtr.Zero);
      return windows;
    }
    static List<IntPtr> Renders(IntPtr main) {
      var results=new List<IntPtr>();
      EnumChildWindows(main,delegate(IntPtr h,IntPtr arg) {
        var buf=new StringBuilder(256);
        GetClassName(h,buf,256);
        if(buf.ToString()=="Chrome_RenderWidgetHostHWND" && IsWindowVisible(h)) results.Add(h);
        return true;
      },IntPtr.Zero);
      // Studio hosts several Chromium views. Reuse the verified message view
      // first, and avoid starting with unrelated floating tool windows.
      results.Reverse();
      results.Add(main);
      if(view!=IntPtr.Zero && results.Remove(view))results.Insert(0,view);
      return results;
    }
    static IAccessible Root(IntPtr handle) {
      var id=new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");
      IAccessible root;
      if(AccessibleObjectFromWindow(handle,0xfffffffc,ref id,out root)!=0) return null;
      return root;
    }
    struct Child {
      public IAccessible Owner;
      public int Id;
    }
    static IEnumerable<Child> ChildNodes(IAccessible a,int start,int n){
      if(n<=0)yield break;
      var data=new object[n]; int got;
      // A virtualized list may shrink between accChildCount and this call.
      // Never publish the surviving fragments as a complete empty frame.
      if(AccessibleChildren(a,start,n,data,out got)<0 || got!=n)throw new COMException();
      Mark();
      for(int i=0;i<got;i++){
        var child=data[i] as IAccessible;
        int id=data[i] is int?(int)data[i]:0;
        if(child==null && id>0)try{child=a.get_accChild(id) as IAccessible;}catch{}
        if(child!=null)yield return new Child{Owner=child,Id=0};
        else if(id>0)yield return new Child{Owner=a,Id=id};
        else throw new COMException();
      }
    }
    static IEnumerable<IAccessible> Children(IAccessible a,int limit=500){
      return ChildNodes(a,0,Math.Min(a.accChildCount,limit)).Where(child=>child.Id==0).Select(child=>child.Owner);
    }
    static int role(IAccessible a,int id=0){try{return Convert.ToInt32(a.get_accRole(id));}catch{return -1;}}
  struct Box {
    public IAccessible Obj;
    public int ChildId;
    public int X,Y,W,H;
    public int Bottom { get { return Y+H; } }
    public int Center { get { return Y+H/2; } }
    public Box(IAccessible obj,int childId=0) {
      Obj=obj; ChildId=childId; obj.accLocation(out X,out Y,out W,out H,childId);
      Mark();
    }
  }
  static IAccessible Header(IAccessible a,int depth) {
    if(depth>4)return null;
    int r=role(a);
    if(r==41)return a.get_accName(0)=="互动消息" ? a : null;
    if(r==20)foreach(var child in Children(a,3)) {
      var label=Header(child,depth+1);
      if(label!=null)return label;
    }
    return null;
  }
  static bool IsCard(IAccessible a,Box box,Rect window) {
    int w=window.right-window.x,h=window.bottom-window.y;
    if(box.X>window.x+w*.67 && box.Y>window.y+h*.21 && box.W<w*.34 && role(a)==20){
      var header=Children(a,1).FirstOrDefault();
      if(header!=null && new Box(header).H<box.H*.3 && Header(header,0)!=null) return true;
    }
    return false;
  }
  static bool InPanelCorner(Box box,Rect window) {
    int w=window.right-window.x,h=window.bottom-window.y;
    return box.W>=w*.12 && box.H>=h*.24 && box.X+box.W>=window.x+w*.78 && box.Bottom>=window.y+h*.55;
  }
  static IAccessible FindCard(IAccessible a,Rect window,int depth) {
    if(a==null||depth>6)return null;
    var box=new Box(a);
    if(!InPanelCorner(box,window))return null;
    if(IsCard(a,box,window))return a;
    if(depth==6)return null;
    int index=0;
    foreach(var child in ChildNodes(a,0,Math.Min(a.accChildCount,500))) {
      index++;
      if(child.Id!=0)continue;
      route.Add(index);
      var found=FindCard(child.Owner,window,depth+1);
      if(found!=null)return found;
      route.RemoveAt(route.Count-1);
    }
    return null;
  }
  static IAccessible Locate(IAccessible root,IntPtr main,IntPtr handle,Rect window) {
    route.Clear();
    uint pid;
    GetWindowThreadProcessId(main,out pid);
    var prefix=main.ToInt64()+","+pid+","+handle.ToInt64()+",";
    if(root!=null && hint!=null && hint.StartsWith(prefix,StringComparison.Ordinal)) {
      try {
        var current=root;
        foreach(string step in hint.Substring(prefix.Length).Split(',')) {
          int index;
          if(!Int32.TryParse(step,out index) || index<1 || index>500 || route.Count==6) {current=null;break;}
          current=Direct(current,index);
          if(current==null || !InPanelCorner(new Box(current),window)){current=null;break;}
          route.Add(index);
        }
        if(current!=null && IsCard(current,new Box(current),window))return current;
      } catch(COMException) {} catch(InvalidComObjectException) {}
      route.Clear();
    }
    return FindCard(root,window,0);
  }
  class Fragment { public string Text; public Box Bounds; public bool Image; }
  static readonly HashSet<string> GiftNames=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
    "小心心","大啤酒","棒棒糖","玫瑰","鲜花","爱你呦","爱你哟","天鹅之梦","送你花花","抖音","抖音音符","墨镜","Thuglife","闪耀星辰","加油鸭"
  };
  static string CanonicalGift(string name) {
    if(String.Equals(name,"Thuglife",StringComparison.OrdinalIgnoreCase))return "墨镜";
    return name=="抖音音符" ? "抖音" : name=="爱你哟" ? "爱你呦" : name;
  }
  // Mirror only the unambiguous subset of the existing Node gift grammar.
  // Never infer an item from an emoji, an unknown image, or a substring.
  static readonly string KnownPattern=String.Join("|",GiftNames.Select(s=>s=="Thuglife"?"(?i:Thuglife)":Regex.Escape(s)));
  static readonly Regex GiftVerb=new Regex(@"给主播送出了?|赠送了?|送出了?|送给主播|送了|投喂了?",RegexOptions.CultureInvariant);
  static readonly Regex GiftBody=new Regex(
    @"^(?:(?:给主播|主播)?:?)?(?:礼物:?)?(?:(?<pre>一[份束只朵]|[0-9]{1,4}[个份支朵瓶根发枚辆颗束只]?))?(?<gift>"+
    KnownPattern+@")(?:(?:连击[xX×✕*]?|[xX×✕*])(?<post>[0-9]{1,4})[个份支朵瓶根发枚辆颗束只]?)?$",RegexOptions.CultureInvariant);
  static readonly Regex GiftImage=new Regex(@"^(?:(?:礼物图标|礼物图片|图片|图标):?)?(?<gift>"+
    KnownPattern+@")(?:礼物图标|礼物图片|图标|图片)?$",RegexOptions.CultureInvariant);
  static readonly Regex QuantityImage=new Regex(@"^(?:连击[xX×✕*]?|[xX×✕*])?[0-9]{1,4}$|^(?:连击[xX×✕*]?|[xX×✕*])$",RegexOptions.CultureInvariant);
  static readonly HashSet<string> Decorations=new HashSet<string>(StringComparer.Ordinal){
    "图片","[图片]","图标","[图标]","礼物图片","礼物图标","未加标签的图片","未标记的图片","Image","image"
  };
  static string Compact(string text) {
    var value=new StringBuilder(text.Length);
    foreach(char c in text)if(!Char.IsWhiteSpace(c))value.Append(c>='！'&&c<='～'?(char)(c-0xfee0):c);
    return value.ToString();
  }
  static string ExactGift(string body) {
    var match=GiftBody.Match(body);
    if(!match.Success)return GlassesBody.IsMatch(body) ? "墨镜" : null;
    string pre=match.Groups["pre"].Value,post=match.Groups["post"].Value;
    if(pre.Length>0 && post.Length>0)return null;
    if(post.Length>0 && post.Trim('0').Length==0)return null;
    if(pre.Length>0 && pre[0]!='一' && !pre.Any(c=>c>='1' && c<='9'))return null;
    return CanonicalGift(match.Groups["gift"].Value);
  }
  static Fragment[] NormalizeGift(Fragment[] line) {
    if(line.Length<2 || line.Length>45 || !line.Any(p=>p.Image))return line;
    string[] fields=line.Select(p=>Compact(p.Text)).ToArray();
    string plain=String.Concat(fields.Where((s,i)=>!line[i].Image));
    var verbs=GiftVerb.Matches(plain);
    int boundary=0,offset=0;
    if(verbs.Count==1) {
      // Leave the complete sender prefix intact, including emoji and badges.
      int end=verbs[0].Index+verbs[0].Length;
      int length=0;
      for(int i=0;i<line.Length;i++) {
        if(line[i].Image)continue;
        length+=fields[i].Length;
        if(length>=end) {
          boundary=i+1;
          offset=end;
          break;
        }
      }
      if(boundary==0 || (verbs[0].Index==0 && !line.Take(boundary-1).Any(p=>p.Image)))return line;
    } else if(verbs.Count==0 && !line[0].Image && line.Length>=3) {
      // Preserve the collector's original structured, verb-less format:
      // one sender followed by a plain gift name and a duplicate image.
      if(!line.Skip(1).Any(p=>!p.Image && GiftNames.Contains(Compact(p.Text))))return line;
      boundary=1;
      offset=fields[0].Length;
    } else return line;
    var remove=new HashSet<int>();
    int icon=-1,icons=0;
    bool glassesEmoji=false;
    string imageGift=null,imageText=null;
    var baseText=new StringBuilder();
    for(int i=0;i<line.Length;i++) {
      if(!line[i].Image) {baseText.Append(fields[i]);continue;}
      if(i<boundary)continue;
      if(QuantityImage.IsMatch(fields[i])) {baseText.Append(fields[i]);continue;}
      remove.Add(i);
      if(Decorations.Contains(fields[i]))continue;
      if(fields[i]=="🕶" || fields[i]=="🕶️"){glassesEmoji=true;continue;}
      var match=GiftImage.Match(fields[i]);
      if(!match.Success)return line;
      string label=match.Groups["gift"].Value;
      string canonical=CanonicalGift(label);
      if(imageGift!=null && imageGift!=canonical)return line;
      icon=i;icons++;imageGift=canonical;imageText=label;
    }
    if(remove.Count==0)return line;
    string explicitGift=ExactGift(baseText.ToString().Substring(offset));
    if(glassesEmoji && explicitGift!="墨镜")return line;
    if(explicitGift!=null) {
      if(imageGift!=null && imageGift!=explicitGift)return line;
    } else {
      // An image may itself be the only source of the gift name. Preserve
      // that image and its position, including when it is labelled "墨镜图标".
      if(verbs.Count!=1 || icons!=1)return line;
      var complete=new StringBuilder();
      for(int i=0;i<line.Length;i++) {
        if(i==icon)complete.Append(imageText);
        else if(!line[i].Image || (i>=boundary && !remove.Contains(i)))complete.Append(fields[i]);
      }
      if(ExactGift(complete.ToString().Substring(offset))!=imageGift)return line;
      remove.Remove(icon);
      if(line[icon].Text!=imageText) {
        line=(Fragment[])line.Clone();
        line[icon]=new Fragment{Image=true,Bounds=line[icon].Bounds,Text=imageText};
      }
    }
    return line.Where((p,i)=>!remove.Contains(i)).ToArray();
  }
  // The official dashboard calls the sunglasses Thuglife. Normalize just
  // the exact gift label for existing consumers, including split labels.
  static readonly Regex GlassesBody=new Regex(
    @"^(?:(?:给主播|主播)?:?)?(?:礼物:?)?(?:一[份束只朵副]|[0-9]{1,4}[个份支朵瓶根发枚辆颗束只副]?)?(?<label>Thuglife|墨镜)(?:(?:连击[xX×✕*]?|[xX×✕*])[0-9]{1,4}(?:[个份支朵瓶根发枚辆颗束只]|连击)?|[0-9]{1,4}[个副])?$",
    RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
  static void MapGlassesField(string[] parts) {
    if(parts.Length==0 || parts.Length>45)return;
    string line=String.Concat(parts);
    if(line.Length>1100)return;
    string compact=Compact(line);
    if(compact.IndexOf("Thuglife",StringComparison.OrdinalIgnoreCase)<0)return;
    var verbs=GiftVerb.Matches(compact);
    int start=verbs.Count==0 ? Compact(parts[0]).Length :
      verbs[verbs.Count-1].Index+verbs[verbs.Count-1].Length;
    if(start==0 || start>=compact.Length)return;
    var label=GlassesBody.Match(compact.Substring(start)).Groups["label"];
    if(!label.Success || label.Value=="墨镜")return;
    int first=start+label.Index,end=first+label.Length,pos=0;
    for(int i=0;i<parts.Length && pos<end;i++) {
      int from=-1,to=-1;
      for(int k=0;k<parts[i].Length && pos<end;k++) {
        if(Char.IsWhiteSpace(parts[i][k]))continue;
        if(pos>=first){if(from<0)from=k;to=k+1;}
        pos++;
      }
      if(from>=0)parts[i]=parts[i].Substring(0,from)+(pos==end?"墨镜":"")+parts[i].Substring(to);
    }
  }
  static readonly Regex VisibleTime=new Regex(@"^(?:[01]?[0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$",RegexOptions.CultureInvariant);
  static int directLists,fallbackLists,examined,largest;
  static IAccessible Direct(IAccessible parent,int index) {
    try { return parent.get_accChild(index) as IAccessible; }
    catch(COMException) {return null;} catch(ArgumentException) {return null;}
  }
  // Chromium maps positive child IDs to one-based positions. Verify that
  // mapping on this specific list with IA2 before using direct tail access.
  // Other providers retain the regular zero-based MSAA enumeration path.
  static Accessible2 DirectTail(IAccessible parent,int count,out IAccessible last) {
    last=Direct(parent,count);
    if(last==null)return null;
    try {
      var services=last as Services;
      if(services==null)return null;
      Guid msaa=typeof(IAccessible).GUID,iid=typeof(Accessible2).GUID;
      Accessible2 obj;
      int position;
      if(services.QueryService(ref msaa,ref iid,out obj)==0 && obj!=null &&
         obj.get_indexInParent(out position)==0 && position==count-1)return obj;
    } catch(COMException) {} catch(InvalidCastException) {}
    return null;
  }
  static List<Box> VisibleTail(IAccessible parent,int count,Box area) {
    largest=Math.Max(largest,count);
    IAccessible last;
    var anchor=DirectTail(parent,count,out last);
    bool direct=anchor!=null;
    if(direct)directLists++;else fallbackLists++;
    var rows=new List<Box>();
    int above=0,collapsed=0;
    // A large virtual list can expose historical entries as zero-sized
    // rectangles. Bound the search even if its provider stops clipping
    // normally. Never interpret hitting this limit as an empty feed.
    int budget=Math.Max(32,Math.Min(128,area.H/4+12));
    bool boundary=false;
    for(int end=count;end>0 && !boundary;) {
      int start=Math.Max(0,end-8);
      var batch=direct ? null : ChildNodes(parent,start,end-start).ToArray();
      for(int i=end;i>start;i--) {
        if(count-i>=budget)throw new COMException();
        Child child;
        if(direct) {
          var obj=i==count ? last : Direct(parent,i);
          if(obj==null)throw new COMException();
          child=new Child{Owner=obj};
        } else child=batch[i-start-1];
        var b=new Box(child.Owner,child.Id);
        examined++;
        if(b.H<=0 || b.W<=0) {
          if(rows.Count>0 && ++collapsed>=4){boundary=true;break;}
          continue;
        }
        collapsed=0;
        if(b.Bottom<=area.Y) {
          if(++above>=2){boundary=true;break;}
          continue;
        }
        above=0;
        if(b.Y<area.Bottom && b.X+ b.W>area.X && b.X<area.X+area.W)rows.Add(b);
      }
      end=start;
    }
    int position;
    // An append is safe. Eviction or recycling of the observed tail during
    // the bounds pass can shift indexes and duplicate a row, so discard it.
    if(anchor!=null && (anchor.get_indexInParent(out position)!=0 || position!=count-1))throw new COMException();
    if(count>budget && rows.Count==0)throw new COMException();
    rows.Reverse();
    return rows;
  }
  static void Gather(Box item,Box area,int depth,List<Fragment> parts,bool giftArea) {
    if(item.W<=0||item.H<=0||
       item.X+item.W<=area.X||item.X>=area.X+area.W||item.Bottom<=area.Y||item.Y>=area.Bottom)return;
    if(depth>14||parts.Count>=300)throw new COMException();
    int r=role(item.Obj,item.ChildId);
    if(r<0)throw new COMException();
    if(r==42||r==43||r==46)return;
    if(r==41||r==40||(r==30 && (item.ChildId!=0||item.Obj.accChildCount==0))) {
      if(item.Center<area.Y||item.Center>=area.Bottom)return;
        if((Convert.ToInt32(item.Obj.get_accState(item.ChildId)) & 0x18000)!=0)return;
        string name=(item.Obj.get_accName(item.ChildId)??"").Trim();
        Mark();
        if(giftArea && r==40 && !GiftNames.Contains(Compact(name)))try{
          var description=(item.Obj.get_accDescription(item.ChildId)??"").Trim();
          if(GiftNames.Contains(Compact(description)))name=description;
        }catch{}
        if(giftArea && r==40 && (name=="未加标签的图片" || name=="未标记的图片"))return;
        if(name.Length>0&&name.Length<=220)parts.Add(new Fragment{Text=name,Bounds=item,Image=r==40});
      return;
    }
    if(item.ChildId!=0)return;
    int count=item.Obj.accChildCount;
    if(count==1) {
      var only=Direct(item.Obj,1);
      if(only!=null) {
        Gather(new Box(only),area,depth+1,parts,giftArea);
        return;
      }
    }
    if(count<=12) {
      foreach(var child in ChildNodes(item.Obj,0,count))
        Gather(new Box(child.Owner,child.Id),area,depth+1,parts,giftArea);
      return;
    }
    // A stable IA2 node can change in place (notably a gift combo).
    // Fresh visible text, counts and deduplication refs are required.
    foreach(var row in VisibleTail(item.Obj,count,area))
      Gather(row,area,depth+1,parts,giftArea);
  }
  // MSAA returns different wrapper objects between reads. IAccessible2's
  // uniqueID follows a visible message node as the list moves. It is neither
  // an account identifier nor a gift transaction identifier.
  [ComImport,Guid("6D5140C1-7436-11CE-8034-00AA006009FA"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Services {
    [PreserveSig] int QueryService(ref Guid service,ref Guid iid,[MarshalAs(UnmanagedType.Interface)] out Accessible2 result);
  }
  [ComImport,Guid("E89F726E-C4F4-4C19-BB19-B647D7FA8478"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Accessible2 {
    // Unused slots: IDispatch (4), IAccessible (21), IAccessible2 (13).
    void D1(); void D2(); void D3(); void D4();
    void A1(); void A2(); void A3(); void A4(); void A5(); void A6(); void A7();
    void A8(); void A9(); void A10(); void A11(); void A12(); void A13(); void A14();
    void A15(); void A16(); void A17(); void A18(); void A19(); void A20(); void A21();
    void RelationsCount(); void Relation(); void Relations(); void Role(); void ScrollTo(); void ScrollToPoint();
    void GroupPosition(); void States(); void ExtendedRole(); void LocalizedExtendedRole();
    void ExtendedStatesCount(); void ExtendedStates(); void LocalizedExtendedStates();
    [PreserveSig] int get_uniqueID(out int value);
    void WindowHandle();
    [PreserveSig] int get_indexInParent(out int value);
  }
  static string RowRef(Box box) {
    try {
      var services=box.Obj as Services;
      if(services==null)return null;
      Guid msaa=typeof(IAccessible).GUID, iid=typeof(Accessible2).GUID;
      Accessible2 obj;
      int value;
      if(services.QueryService(ref msaa,ref iid,out obj)==0 && obj!=null &&
        obj.get_uniqueID(out value)==0 && value!=0)return value.ToString()+"."+box.ChildId.ToString();
    } catch(COMException) {} catch(InvalidCastException) {}
    return null;
  }
  class Row { public string area; public string[] parts; public bool structured=true; public string key; public string @ref; }
  class GiftRow : Row { public int[] images; }
  class ChatRow : Row { public int[] images; public string cheerKey; }
  // A new "布布加油" can push an identical line out of a full chat panel.
  // Track the position of the message body, not the sender or the number
  // of identical lines. Keep only the previous page's node IDs, never text.
  sealed class ChatWindow {
    readonly string prefix="win-cheer-"+Guid.NewGuid().ToString("N")+"-";
    Dictionary<string,int> previous=new Dictionary<string,int>();
    long first;
    public string[] Keys(string[] nodes) {
      var keys=new string[nodes.Length];
      // Never change an already anchored page to ordinal deduplication
      // just because IA2 is temporarily unavailable on the next pass.
      if(!nodes.Any(n=>n!=null))return previous.Count==0 ? keys : Enumerable.Repeat("",nodes.Length).ToArray();
      // The last row can be a fixed notification while all real comments
      // scroll above it. Use the displacement shared by surviving bodies.
      // No overlap (repaint) keeps the current origin. Prefer no movement
      // on ties rather than counting an old comment a second time.
      var shifts=new Dictionary<int,int>();
      var current=new Dictionary<string,int>();
      for(int i=0;i<nodes.Length;i++){
        string node=nodes[i];
        if(node==null || current.ContainsKey(node))continue;
        current[node]=i;
        int old,count;
        if(!previous.TryGetValue(node,out old))continue;
        int shift=old-i;
        shifts.TryGetValue(shift,out count);
        shifts[shift]=count+1;
      }
      if(shifts.Count!=0)first+=shifts.OrderByDescending(p=>p.Value).ThenBy(p=>Math.Abs(p.Key)).First().Key;
      for(int i=0;i<nodes.Length;i++){
        long position=first+i;
        keys[i]=nodes[i]==null || position<0 ? "" : prefix+position;
      }
      previous=current;
      return keys;
    }
  }
  static readonly ChatWindow chatWindow=new ChatWindow();
  static Row FormatRow(string area,Fragment[] ordered,string key,string originalRef) {
    if(area!="gift")return new ChatRow{area=area,parts=ordered.Select(p=>p.Text).ToArray(),key=key,
      images=Enumerable.Range(0,ordered.Length).Where(i=>ordered[i].Image).ToArray()};
    var kept=NormalizeGift(ordered);
    var parts=kept.Select(p=>p.Text).ToArray();
    MapGlassesField(parts);
    return new GiftRow{area=area,parts=parts,key=key,@ref=originalRef,
      images=Enumerable.Range(0,kept.Length).Where(i=>kept[i].Image).ToArray()};
  }
  static void ReadArea(Box box,string area,List<Row> rows,ref int empty) {
    var parts=new List<Fragment>();
    Gather(box,box,0,parts,area=="gift");
    string placeholder=area=="chat"?"展示本场直播的评论互动消息":"展示本场直播的礼物消息";
    if(parts.Any(p=>p.Text==placeholder))empty++;
    var lines=new List<List<Fragment>>();
    foreach(var part in parts.Where(p=>p.Text!=placeholder).OrderBy(p=>p.Bounds.Center)) {
      var line=lines.LastOrDefault();
      if(line==null || part.Bounds.Center-line[0].Bounds.Center>Math.Max(5,Math.Min(line[0].Bounds.H,part.Bounds.H)*.58)){
        line=new List<Fragment>();lines.Add(line);
      }
      line.Add(part);
    }
    var timeOccurrences=new Dictionary<string,int>();
    var chatNodes=new List<string>();
    var chatRows=new List<ChatRow>();
    foreach(var line in lines){
      var ordered=line.OrderBy(p=>p.Bounds.X).Take(46).ToArray();
      // Determine identity from the original, visible node before stripping
      // the timestamp or any redundant artwork.
      var anchor=ordered.FirstOrDefault(p=>!VisibleTime.IsMatch(p.Text));
      var times=ordered.Select(p=>p.Text).Where(value=>VisibleTime.IsMatch(value)).Take(2).ToArray();
      string key=null;
      if(times.Length==1 && ordered.Length>1){
        string time=times[0].PadLeft(8,'0');
        int occurrence;
        timeOccurrences.TryGetValue(time,out occurrence);
        timeOccurrences[time]=occurrence+1;
        key="time:"+time+":"+occurrence;
        ordered=ordered.Where(p=>p.Text!=times[0]).ToArray();
      }
      var formatted=FormatRow(area,ordered,key,area=="gift" && anchor!=null ? RowRef(anchor.Bounds) : null);
      rows.Add(formatted);
      if(area=="chat"){
        // Entry/like notices can stay pinned underneath the scrolling chat.
        // Keep them in the reader output, but out of the position sequence.
        int colon=Array.FindIndex(ordered,p=>p.Text==":" || p.Text=="：");
        if(colon<0 && !ordered.Any(p=>p.Text.Contains(":")||p.Text.Contains("：")) &&
           Regex.IsMatch(String.Concat(ordered.Select(p=>p.Text)),@"(?:来了|进入了?直播间|关注了(?:你|主播)|(?:为|给)主播点(?:了)?赞了?|加入了粉丝团)$"))continue;
        if(colon<0)colon=Array.FindIndex(ordered,p=>p.Text.EndsWith(":")||p.Text.EndsWith("："));
        int from=colon>=0 ? colon+1 : Math.Min(1,ordered.Length-1);
        var body=ordered.Skip(from).FirstOrDefault(p=>!p.Image);
        string node=body==null ? null : RowRef(body.Bounds);
        if(node==null && anchor!=null && anchor!=body)node=RowRef(anchor.Bounds);
        chatNodes.Add(node);
        chatRows.Add((ChatRow)formatted);
      }
    }
    if(chatNodes.Count>0){
      var keys=chatWindow.Keys(chatNodes.ToArray());
      for(int i=0;i<keys.Length;i++){
        chatRows[i].cheerKey=keys[i];
      }
    }
  }
  class Snapshot {
    public bool connected; public int placeholders;
    public bool cached;
    public string reason="read_error";
    public long readMs,locateMs,giftMs,chatMs;
    public List<Row> rows=new List<Row>();
    public Snapshot Fail(string why) {
      connected=false; reason=why; rows.Clear(); placeholders=0;
      return this;
    }
  }
  static IAccessible card;
  static IntPtr view;
  static IntPtr win;
  static uint ownerPid;
  static bool Available() {
    uint pid;
    return win!=IntPtr.Zero && IsWindowVisible(win) && !IsIconic(win)
      && GetWindowThreadProcessId(win,out pid)!=0 && pid==ownerPid;
  }
  // Only retain the verified containers. No text fragments, active users,
  // row keys, gifts, or chat messages survive in this cache.
  class Layout {
    public IAccessible Label;
    public Rect Window;
    public Box Body,Divider;
    public Box[] Zones;
    static bool Unchanged(Box saved) {
      var b=new Box(saved.Obj);
      return b.X==saved.X && b.Y==saved.Y && b.W==saved.W && b.H==saved.H;
    }
    public static bool Visible(IAccessible node) {
      return (Convert.ToInt32(node.get_accState(0)) & 0x18000)==0;
    }
    public bool Matches() {
      Rect current;
      return GetWindowRect(win,out current) && current.Equals(Window)
        && Label.get_accName(0)=="互动消息" && Visible(Label)
        && Unchanged(Body) && Unchanged(Divider) && Unchanged(Zones[0]) && Unchanged(Zones[1])
        && Visible(Zones[0].Obj) && Visible(Zones[1].Obj);
    }
  }
  static Layout verified;
  static Box[] VerifyLayout(Snapshot result) {
    if(verified!=null) {
      try {
        if(verified.Matches()) {
          result.cached=true;
          return verified.Zones;
        }
      } catch(COMException) {} catch(InvalidComObjectException) {}
      verified=null;
    }
    Rect window;
    if(!GetWindowRect(win,out window))return null;
    var sections=Children(card,4).ToList();
    if(sections.Count<2)return null;
    var label=Header(sections[0],0);
    if(label==null)return null;
    var body=new Box(sections[1]);
    if(body.H<100||body.W<120)return null;
    var boxes=Children(body.Obj).Select(a=>new Box(a)).Where(b=>b.W>=body.W*.8 && b.W<=body.W*1.08 &&
      b.Y>=body.Y-2 && b.Bottom<=body.Bottom-body.H*.045 && role(b.Obj)==20).OrderBy(b=>b.Y).ToList();
    var zones=boxes.Where(b=>b.H>body.H*.115).ToArray();
    if(zones.Length!=2 || zones[0].Bottom>zones[1].Y)return null;
    var divider=boxes.FirstOrDefault(b=>b.Y>=zones[0].Bottom-4 && b.Bottom<=zones[1].Y+4 && b.H<body.H*.11);
    if(divider.Obj==null || !Layout.Visible(label) || !Layout.Visible(zones[0].Obj) || !Layout.Visible(zones[1].Obj))return null;
    verified=new Layout{Window=window, Label=label, Body=body, Divider=divider, Zones=zones};
    return zones;
  }
  static Snapshot Read(Snapshot result,Stopwatch age) {
    // The panel's header and both feed boundaries are validated on every
    // pass. A healthy panel does not need a periodic full-window rescan.
    Mark(1);
    if(win==IntPtr.Zero||card==null){
      card=null; verified=null;
      var windows=StudioWindows(win);
      foreach(var candidate in windows){
        Rect window;
        if(!GetWindowRect(candidate,out window))continue;
        foreach(var handle in Renders(candidate)){
          try{card=Locate(Root(handle),candidate,handle,window);}catch{card=null;}
          if(card!=null){view=handle;break;}
        }
        if(card!=null){win=candidate;GetWindowThreadProcessId(win,out ownerPid);break;}
      }
      if(card==null){win=IntPtr.Zero;return result.Fail(windows.Count==0?"window":"panel");}
    }
    if(!Available()){card=null;return result.Fail("window");}
    if(!IsWindowVisible(view)){card=null;return result.Fail("panel");}
    Mark(2);
    var zones=VerifyLayout(result);
    if(zones==null){card=null;return result.Fail("layout");}
    if(workerMode && !result.cached) {
      hint=win.ToInt64()+","+ownerPid+","+view.ToInt64()+","+String.Join(",",route);
      if(hint!=sentHint) {
        PrivateLine("!W"+hint);
        sentHint=hint;
      }
    }
    result.locateMs=age.ElapsedMilliseconds;
    Mark(3);
    try {ReadArea(zones[0],"gift",result.rows,ref result.placeholders);}
    finally {result.giftMs=age.ElapsedMilliseconds-result.locateMs;}
    Mark(4);
    try {ReadArea(zones[1],"chat",result.rows,ref result.placeholders);}
    finally {result.chatMs=age.ElapsedMilliseconds-result.locateMs-result.giftMs;}
    if(!Available()){card=null;return result.Fail("window");}
    if(!IsWindowVisible(view)){card=null;return result.Fail("panel");}
    result.reason="connected";
    result.connected=true;
    return result;
  }
  const int SlowMs=5500,StallMs=2200;
  static readonly object privateGate=new object();
  static void PrivateLine(string value) {
    lock(privateGate) {
      Console.WriteLine(value);
      Console.Out.Flush();
    }
  }
  // The guard owns a job containing only its own newly created worker. A
  // forced shutdown closes the job handle even if the scan STA is wedged.
  [StructLayout(LayoutKind.Sequential)]
  struct JobLimits {
    public long PerProcess,PerJob;
    public uint Flags;
    public UIntPtr MinWorkingSet,MaxWorkingSet;
    public uint ActiveLimit;
    public UIntPtr Affinity;
    public uint Priority,Scheduling;
    public ulong Reads,Writes,Other,ReadBytes,WrittenBytes,OtherBytes;
    public UIntPtr ProcessMemory,JobMemory,ProcessPeak,JobPeak;
  }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr security,string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int infoClass,ref JobLimits limits,int cb);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  sealed class Worker {
    public Process Process;
    public readonly BlockingCollection<string> Messages=new BlockingCollection<string>();
    public int Pid;
    IntPtr job;
    public bool Bound {get{return job!=IntPtr.Zero;}}
    public Worker(string path,int guardPid) {
      var info=new ProcessStartInfo(path,"--worker "+guardPid) {
        UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,
        StandardOutputEncoding=new UTF8Encoding(false)
      };
      info.EnvironmentVariables[HintKey]=hint??"";
      Process=new Process{StartInfo=info};
      Process.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs args) {
        Messages.Add(args.Data??"!E");
      };
      if(!Process.Start())throw new InvalidOperationException();
      try {
        Pid=Process.Id;
        job=CreateJobObject(IntPtr.Zero,null);
        if(job!=IntPtr.Zero) {
          var limits=new JobLimits{Flags=0x2000};
          if(!SetInformationJobObject(job,9,ref limits,Marshal.SizeOf(typeof(JobLimits))) ||
              !AssignProcessToJobObject(job,Process.Handle)) {
            CloseHandle(job); job=IntPtr.Zero;
          }
        }
        Process.BeginOutputReadLine();
      } catch {Stop();throw;}
    }
    public bool Stop() {
      // Do not create another reader until Windows confirms termination.
      try {
        try {if(!Process.HasExited)Process.Kill();} catch(InvalidOperationException) {}
        catch(System.ComponentModel.Win32Exception) {}
        if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
        if(!Process.WaitForExit(800))return false;
        Process.Dispose();
        return true;
      } catch {return false;}
    }
  }
  static bool AcceptHint(string value) {
    if(value.Length>128)return false;
    var tokens=value.Split(',');
    long main,render;
    uint pid;
    if(tokens.Length<4 || tokens.Length>9 || !Int64.TryParse(tokens[0],out main) ||
       !UInt32.TryParse(tokens[1],out pid) || !Int64.TryParse(tokens[2],out render) ||
       main==0 || render==0 || pid==0)return false;
    win=new IntPtr(main);ownerPid=pid;view=new IntPtr(render);
    hint=value;
    return true;
  }
  static void Report(Worker worker,string raw,int restarts,long guardMs,long stallMs,int lastStage,int rescuedStage) {
    // Forward a worker's one fresh snapshot exactly once. Only bounded
    // numerical supervisor diagnostics are appended; no progress messages.
    var line=raw.Substring(0,raw.Length-1)+",\"workerPid\":"+worker.Pid+
      ",\"workerRestarts\":"+restarts+",\"guardMs\":"+guardMs+",\"stallMs\":"+stallMs+
      ",\"lastStage\":"+lastStage+",\"rescuedStage\":"+rescuedStage+
      ",\"jobBound\":"+(worker.Bound?"true":"false")+"}";
    Console.WriteLine(line);
    Console.Out.Flush();
  }
  static int Supervise(Process parent) {
    var timer=Stopwatch.StartNew();
    long begin=0,last=0,largestGap=0;
    int restarts=0,attempt=0,lastStage=0,rescuedStage=0,slowRun=0;
    bool pending=true,started=false;
    Worker worker=null;
    string path;
    int guardPid;
    using(var current=Process.GetCurrentProcess()){path=current.MainModule.FileName;guardPid=current.Id;}
    try {
      while(!parent.HasExited) {
        if(worker==null) {
          if(started)restarts++;
          if(!pending){begin=timer.ElapsedMilliseconds;pending=true;}
          last=timer.ElapsedMilliseconds;
          worker=new Worker(path,guardPid);
          started=true;
        }
        string line;
        bool got=worker.Messages.TryTake(out line,50);
        long now=timer.ElapsedMilliseconds;
        if(parent.HasExited)return 0;
        if(win!=IntPtr.Zero && (!Available() || !IsWindowVisible(view))) {
          var reason=!Available()?"window":"panel";
          Report(worker,json.Serialize(new Snapshot{reason=reason,readMs=now-begin}),restarts,
                 now-begin,Math.Max(largestGap,now-last),lastStage,rescuedStage);
          win=view=IntPtr.Zero;ownerPid=0;hint=null;
          if(!worker.Stop())return 2;
          worker=null;pending=false;attempt=slowRun=lastStage=rescuedStage=0;largestGap=0;
          continue;
        }
        if(!pending && got && line=="!B") {
          pending=true;begin=now;last=now;
        }
        largestGap=Math.Max(largestGap,now-last);
        // The original poll's time budget spans its one possible recovery.
        // Continuous but slow progress cannot prolong this deadline.
        if(pending && now-begin>=SlowMs) {
          Report(worker,json.Serialize(new Snapshot{reason="slow",readMs=now-begin}),restarts,
                 now-begin,largestGap,lastStage,rescuedStage);
          if(!worker.Stop())return 2;
          worker=null;pending=false;attempt=lastStage=rescuedStage=0;largestGap=0;
          if(++slowRun>=3)return 2;
          continue;
        }
        if(got) {
          if(line=="!B") {last=now;continue;}
          if(line.Length==2 && line[0]=='!' && line[1]>='1' && line[1]<='4') {
            lastStage=line[1]-'0';last=now;continue;
          }
          if(line.StartsWith("!W",StringComparison.Ordinal) && AcceptHint(line.Substring(2))) {
            last=now;continue;
          }
          if(pending && line.Length>=2 && line[0]=='{' && line[line.Length-1]=='}') {
            Report(worker,line,restarts,now-begin,largestGap,lastStage,rescuedStage);
            last=now;begin=now;pending=false;attempt=slowRun=lastStage=rescuedStage=0;largestGap=0;
            continue;
          }
          if(line!="!E")return 2;
        }
        if(!got && now-last<StallMs)continue;
        if(!pending){pending=true;begin=last;}
        if(attempt>0) {
          if(!got)continue;
          Report(worker,json.Serialize(new Snapshot{reason="read_error",readMs=now-begin}),
                 restarts,now-begin,largestGap,lastStage,rescuedStage);
          return 2;
        }
        // Replace once on a real stall or an unexpected worker exit.
        // Do not reset the original budget or the Node deduplication state.
        attempt=1;rescuedStage=lastStage;
        if(!worker.Stop())return 2;
        worker=null;
      }
      return 0;
    } catch(System.IO.IOException){return 0;} catch {return 2;}
    finally {if(worker!=null)worker.Stop();}
  }
  static int Scan(Process parent) {
    int i=0,lastProgress=0;
    bool busy=false;
    var age=new Stopwatch();
    Timer pulse=null;
    if(workerMode) {
      hint=Environment.GetEnvironmentVariable(HintKey);
      if(!String.IsNullOrEmpty(hint)) {
        if(!AcceptHint(hint)){hint=null;win=view=IntPtr.Zero;ownerPid=0;}
      }
      // Independent fallback for hosts that disallow nested job objects.
      var exitThread=new Thread(delegate() {
        try{parent.WaitForExit();}catch{}
        Environment.Exit(0);
      });
      exitThread.IsBackground=true;exitThread.Start();
      pulse=new Timer(delegate(object unused) {
        lock(privateGate) {
          if(!busy || lastProgress==progress || stage==0)return;
          lastProgress=progress;
          try {PrivateLine("!"+stage);}
          catch(System.IO.IOException){Environment.Exit(0);}
        }
      },null,120,120);
    }
    while(true) {
      if(parent!=null && parent.HasExited)return 0;
      var s=new Snapshot();
      directLists=fallbackLists=examined=largest=0;
      lock(privateGate) {
        age.Restart();lastProgress=progress;stage=0;busy=true;
        if(workerMode)PrivateLine("!B");
      }
      for(int attempt=0;attempt<2;attempt++) {
        try {Read(s,age);break;} catch {
          if(s.locateMs==0)card=null;
          s.Fail("read_error");
          if(attempt!=0 || age.ElapsedMilliseconds>900 || !Available())break;
          s=new Snapshot();
        }
      }
      lock(privateGate) {
        busy=false;s.readMs=age.ElapsedMilliseconds;
        if(s.locateMs==0 && s.giftMs==0 && s.chatMs==0)s.locateMs=s.readMs;
        if(workerMode && s.readMs>=SlowMs)s.Fail("slow");
      }
      GC.KeepAlive(pulse);
      if(!workerMode) {
        Console.WriteLine(json.Serialize(new{connected=s.connected,areas=s.connected?2:0,emptyLabels=s.placeholders,
          chatLines=s.rows.Count(r=>r.area=="chat"),giftLines=s.rows.Count(r=>r.area=="gift"),
          s.reason,s.readMs,s.locateMs,s.giftMs,s.chatMs,s.cached,directLists,fallbackLists,examined,largest}));
        if(++i>=3)return s.connected?0:1;
      } else PrivateLine(json.Serialize(s));
      Thread.Sleep(s.connected?190:480);
    }
  }
  [STAThread] static int Main(string[] args) {
    Console.OutputEncoding=new UTF8Encoding(false);
    // Offline regression fixture. Does not open or inspect any window.
    if(args.Length==1 && args[0]=="--chat-window-fixture" && Console.IsInputRedirected){
      foreach(var nodes in json.Deserialize<string[][]>(Console.ReadLine()))
        Console.WriteLine(json.Serialize(chatWindow.Keys(nodes)));
      return 0;
    }
    SetProcessDPIAware();
    if(args.Length==0)return Scan(null);
    if(args.Length!=2 || !Console.IsOutputRedirected || (args[0]!="--pipe" && args[0]!="--worker"))return 2;
    workerMode=args[0]=="--worker";
    try {
      using(var parent=Process.GetProcessById(Int32.Parse(args[1])))
        return workerMode ? Scan(parent) : Supervise(parent);
    } catch(System.IO.IOException){return 0;} catch {return 2;}
  }
}

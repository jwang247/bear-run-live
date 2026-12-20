using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation;
using Accessibility;

// A one-shot, fail-closed reader. No focus changes, actions, screen capture,
// browser connection, value patterns or access to the contents of text inputs.
internal static class StudioLikes {
    const string App = "直播伴侣";
    const long MaxSafe = 9007199254740991L;
    const string Label = @"(?:本场(?:累计)?点赞(?:次数|数|总数)?|累计点赞(?:次数|数)?|总点赞(?:数|次数)|点赞(?:次数|数|总数))";
    const string Count = @"(?<n>0|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]*)\s*次?";
    static readonly Regex Metric = new Regex(@"\A(?:" + Label + @"\s*:?\s*" + Count + "|" + Count + @"\s*" + Label + @")\z");
    static readonly Regex Key = new Regex(@"\A" + Label + @"\s*:?\z");
    static readonly Regex Number = new Regex(@"\A" + Count + @"\z");
    static readonly Regex Data = new Regex(@"\A(?:实时(?:直播)?数据|本场(?:直播)?数据|直播数据(?:概览)?|本场概览|数据概览|核心数据|数据看板|实时指标|在线人数|实时在线|累计观看(?:人数|人次)?|观看人次|本场观看(?:人数|人次)?|新增粉丝|新增关注|本场观众)\z");
    static readonly Regex Bad = new Regex(@"互动消息|全部消息|观众消息|弹幕|评论区|聊天|礼物记录|礼物消息|榜单|排行榜|回放|历史|复盘|往期|上场数据|上场直播|上一场|上一周|上一天|今日数据|昨日|近[0-9]+天|本周|近一周|趋势图|直播记录|直播总结|直播报告|每分钟|每小时|人均点赞|点赞人数|分时数据|每秒|每分|/分|/秒");
    static readonly Regex BadClass = new Regex("chat[-_]?list|chat[-_]?panel|message[-_]?list|message[-_]?panel|comment[-_]?list|danmu|danmaku|replay|history|audience[-_]?list", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly HashSet<string> DataWindows = new HashSet<string> {
        "本场直播数据", "实时直播数据", "直播数据", "本场数据", "实时数据",
        "直播伴侣 - 直播数据", "直播伴侣 - 实时数据", "直播伴侣 - 本场数据"
    };
    enum Kind { Empty, Other, Block, Data, Live, Offline, Key, Count, Metric, Document }
    sealed class Node {
        public Kind Type;
        public long Value;
        public Rect Box;
        public List<Node> Children;
        public Node(Kind type) { Type = type; }
        public void Add(Node n) {
            if (Children == null) Children = new List<Node>();
            Children.Add(n);
        }
    }
    // Classify immediately; the reduced tree never retains UI strings.
    static Node Parse(string text) {
        if (String.IsNullOrWhiteSpace(text)) return new Node(Kind.Empty);
        if (text.Length > 96) return new Node(Kind.Other);
        // Do not turn superscripts, circled digits or shorthand units into
        // an apparent integer. Only full-width digits and punctuation vary.
        string s = text.Trim().Replace('：',':').Replace('，',',');
        if (s.IndexOfAny(WideDigits) >= 0) {
            char[] chars=s.ToCharArray();
            for(int i=0;i<chars.Length;i++)if(chars[i]>='０' && chars[i]<='９')
                chars[i]=(char)('0'+chars[i]-'０');
            s=new string(chars);
        }
        if (s == "开始直播" || s == "未开播" || s == "已下播" || s == "直播已结束" ||
            s == "直播结束" || s == "直播未开始" || s == "已结束直播" || s == "准备开播")
            return new Node(Kind.Offline);
        if (s == "结束直播" || s == "直播中" || s == "正在直播" || s == "下播" || s == "停止直播")
            return new Node(Kind.Live);
        if (Bad.IsMatch(s) || Units.Contains(s)) return new Node(Kind.Block);
        if (Data.IsMatch(s)) return new Node(Kind.Data);
        if (Key.IsMatch(s)) return new Node(Kind.Key);
        Match m = Metric.Match(s);
        bool combined = m.Success;
        if (!combined) m = Number.Match(s);
        long total;
        if (m.Success && Int64.TryParse(m.Groups["n"].Value.Replace(",",""), NumberStyles.None,
                  CultureInfo.InvariantCulture, out total) && total <= MaxSafe)
            return new Node(combined ? Kind.Metric : Kind.Count) { Value=total };
        return new Node(Kind.Other);
    }

    static readonly char[] WideDigits="０１２３４５６７８９".ToCharArray();
    static readonly HashSet<string> Units = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "万","万+","亿","千","w","w+","k","k+","m","约","≈","+","人","人次","%","/min"
    };
    // Only two adjacent, aligned, explicitly paired fields may form a
    // split metric. Never search for the nearest number across the window.
    static bool Close(Rect a, Rect b) {
        double h = Math.Min(a.Height,b.Height);
        if (h <= 0 || h > 100 || a.Width <= 0 || b.Width <= 0) return false;
        double dy=Math.Abs(a.Top+a.Height/2-b.Top-b.Height/2);
        double dx=Math.Abs(a.Left+a.Width/2-b.Left-b.Width/2);
        double gapX=Math.Max(a.Left-b.Right,b.Left-a.Right);
        double gapY=Math.Max(a.Top-b.Bottom,b.Top-a.Bottom);
        return (dy <= .6*h && gapX >= -.5*h && gapX <= 3*h) ||
               (gapY >= -.5*h && gapY <= 1.5*h && (dx <= h || Math.Abs(a.Left-b.Left) <= .5*h));
    }
    static Node Unwrap(Node n) {
        while(n.Type == Kind.Empty && n.Children != null && n.Children.Count == 1)
            n=n.Children[0];
        return n;
    }
    sealed class Sample {
        readonly HashSet<long> totals = new HashSet<long>();
        readonly HashSet<int> owners = new HashSet<int>();
        readonly HashSet<int> active = new HashSet<int>();
        bool offline;
        public void Scan(Node n, int pid, bool stats, bool isRoot) {
            if(n.Type == Kind.Block) return;
            if(n.Type == Kind.Live) active.Add(pid);
            if(n.Type == Kind.Offline) offline=true;
            if(n.Type == Kind.Data) stats=true;
            if(n.Type == Kind.Metric && stats){totals.Add(n.Value);owners.Add(pid);}
            if(n.Children == null) return;
            // Hidden message/record panels must not lend their labels to a
            // neighbouring number. A heading often sits in a blank wrapper.
            bool blocked=false, header=false;
            foreach(Node child in n.Children) {
                Kind kind=Unwrap(child).Type;
                if(kind == Kind.Block) blocked=true;
                if(kind == Kind.Data) header=true;
            }
            // Chromium can flatten all of Studio into a single Document.
            // Its "互动消息" heading must not invalidate an earlier, separate
            // statistics strip. Never use text after a blocked heading.
            if(n.Type==Kind.Document && blocked) {
                bool inStrip=stats;
                for(int i=0;i<n.Children.Count;i++){
                    Node a=Unwrap(n.Children[i]);
                    if(a.Type==Kind.Block)break;
                    if(a.Type==Kind.Data)inStrip=true;
                    if(inStrip && i+1<n.Children.Count && (a.Type==Kind.Count||a.Type==Kind.Key)){
                        Node b=Unwrap(n.Children[i+1]);
                        Node label=a.Type==Kind.Key?a:b, value=a.Type==Kind.Key?b:a;
                        bool unique=i+2==n.Children.Count ||
                            (Unwrap(n.Children[i+2]).Type!=Kind.Count && Unwrap(n.Children[i+2]).Type!=Kind.Block);
                        if(unique && label.Type==Kind.Key && value.Type==Kind.Count && Close(label.Box,value.Box)){
                            totals.Add(value.Value);owners.Add(pid);i++;continue;
                        }
                    }
                    if(a.Type==Kind.Metric && i+1<n.Children.Count && Unwrap(n.Children[i+1]).Type==Kind.Block)continue;
                    Scan(n.Children[i],pid,inStrip,false);
                }
                return;
            }
            if(blocked && !isRoot && !header) return;
            if(header && !blocked) stats=true;
            if(blocked) stats=false;
            int first=0,last=n.Children.Count-1;
            if(stats && header) {
                while(first<last && Unwrap(n.Children[first]).Type==Kind.Data)first++;
                while(last>first && Unwrap(n.Children[last]).Type==Kind.Data)last--;
            }
            if(stats && last-first==1) {
                Node a=Unwrap(n.Children[first]), b=Unwrap(n.Children[last]);
                if(a.Type == Kind.Count){Node t=a;a=b;b=t;}
                if(a.Type == Kind.Key && b.Type == Kind.Count && Close(a.Box,b.Box)) {
                    totals.Add(b.Value);owners.Add(pid);
                }
            }
            foreach(Node child in n.Children) Scan(child,pid,stats,false);
        }
        public long? Result() {
            if(offline || active.Count!=1 || owners.Count!=1 || !owners.SetEquals(active) || totals.Count!=1) return null;
            foreach(long value in totals) return value;
            return null;
        }
    }

    delegate bool Callback(IntPtr window,IntPtr tag);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback,IntPtr tag);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out int pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder buf,int cap);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    static readonly HashSet<int> allowed = new HashSet<int>();
    static readonly Stopwatch timer = new Stopwatch();
    static int remaining=1800;
    static void Budget() {
        if(--remaining<0 || timer.ElapsedMilliseconds>2750) throw new TimeoutException();
    }
    static bool Skip(ControlType t) {
        return t==ControlType.Edit || t==ControlType.ComboBox || t==ControlType.List ||
            t==ControlType.ListItem || t==ControlType.Tree || t==ControlType.TreeItem ||
            t==ControlType.Menu || t==ControlType.MenuBar || t==ControlType.MenuItem ||
            t==ControlType.ToolTip || t==ControlType.DataGrid || t==ControlType.Table;
    }
    static void Collect(AutomationElement el, Node parent, Rect bounds, int depth) {
        if(depth>23)throw new TimeoutException();
        AutomationElementCollection children=el.FindAll(TreeScope.Children,Condition.TrueCondition);
        foreach(AutomationElement a in children) {
            Budget();
            var v=a.Cached;
            if(!allowed.Contains(v.ProcessId) || v.IsOffscreen || v.IsPassword || Skip(v.ControlType))continue;
            if(BadClass.IsMatch(v.ClassName??"")) continue;
            Rect r=v.BoundingRectangle;
            bool visible=!r.IsEmpty && r.Width>0 && r.Height>0;
            if(visible && !r.IntersectsWith(bounds)) continue;
            var t=v.ControlType;
            if(t==ControlType.Image || t==ControlType.ScrollBar || t==ControlType.Separator) continue;
            Node n=visible ? Parse(v.Name) : new Node(Kind.Empty);
            if(t==ControlType.Document && n.Type!=Kind.Block)n.Type=Kind.Document;
            n.Box=r;
            parent.Add(n);
            if(n.Type==Kind.Block || t==ControlType.Text || t==ControlType.Button ||
               t==ControlType.CheckBox || t==ControlType.RadioButton || t==ControlType.Hyperlink ||
               t==ControlType.Slider || t==ControlType.ProgressBar) continue;
            Collect(a,n,bounds,depth+1);
        }
    }
    [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr hwnd, uint obj, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IAccessible acc);
    [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible root, int start, int count, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex=2)] object[] items, out int got);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hwnd,Callback callback,IntPtr extra);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int cap);

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    // Current Studio renders a single flat status strip. Only match its
    // named image, adjacent integer and neighbours, never the chat or a
    // nearby anonymous number. Share the message reader's MSAA transport.
    static long? StripTotal(string[] names,int[] roles,Rect[] boxes,Rect window,bool live) {
        if(!live || names.Length!=6 || names[0]!="在线观众" || names[2]!="本场点赞" || names[4]!="本场音浪")
            return null;
        for(int i=0;i<6;i++){
            if(roles[i]!=(i%2==0?40:41))return null;
            var b=boxes[i];
            if(b.IsEmpty||b.Height<=0||b.Width<=0||b.Height>100||!window.Contains(b)
                ||b.Bottom>window.Top+window.Height*.26)return null;
            if(i>0 && (b.Left<boxes[i-1].Left || Math.Abs(b.Top+b.Height*.5-boxes[0].Top-boxes[0].Height*.5)>Math.Max(6,boxes[0].Height*.65)))return null;
            if(i%2==1 && !Close(boxes[i-1],b))return null;
        }
        Node likes=Parse(names[3]);
        return likes.Type==Kind.Count?(long?)likes.Value:null;
    }
    // An unavailable counter should never continuously stall messages.
    // Keep only retry time and a coarse health code, never any user data.
    static string mark;
    static void Note(string code){
        try{File.WriteAllText(mark,code);}catch{}
    }
    static long? SampleWithBackoff(){
        mark=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,".likes-health");
        if(File.Exists(mark)){
            double seconds=(DateTime.UtcNow-File.GetLastWriteTimeUtc(mark)).TotalSeconds;
            if(seconds>=0 && seconds<(File.ReadAllText(mark)=="ok"?4.0:40.0))return null;
        }
        Note("begin");
        long? n=Read();
        if(n.HasValue)Note("ok");
        return n;
    }
    static bool ValidStrip(){
        var box=new Rect(0,0,1280,720);
        var names=new[]{"在线观众","1","本场点赞","118","本场音浪","2"};
        var roles=new[]{40,41,40,41,40,41};
        var bounds=new Rect[6];
        for(int i=0;i<6;i++)bounds[i]=new Rect(500+i*24,52,18,17);
        if(StripTotal(names,roles,bounds,box,true)!=118||StripTotal(names,roles,bounds,box,false)!=null)return false;
        names[3]="1.2万";if(StripTotal(names,roles,bounds,box,true)!=null)return false;
        names[3]="0";if(StripTotal(names,roles,bounds,box,true)!=0)return false;
        roles[2]=41;if(StripTotal(names,roles,bounds,box,true)!=null)return false;
        roles[2]=40;bounds[3]=new Rect(572,350,18,17);
        return StripTotal(names,roles,bounds,box,true)==null;
    }
    static Rect Bounds(IAccessible a){
        int x,y,w,h;a.accLocation(out x,out y,out w,out h,0);
        return w<=0||h<=0?Rect.Empty:new Rect(x,y,w,h);
    }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out ScreenBox bounds);
    struct ScreenBox{public int left,top,right,bottom;}
    sealed class Cell{
        public int Role;
        public Rect Box;
        public string Value;
    }
    sealed class Header{
        public Rect Screen,Bar,Footer;
        public bool LiveTitle,LiveTime,Offline;
        public List<Cell> Row = new List<Cell>();
        public Header(Rect screen){
            Screen=screen;
            Bar=new Rect(screen.Left+screen.Width*.215,screen.Top,screen.Width*.545,screen.Height*.22);
            Footer=new Rect(screen.Left+screen.Width*.51,screen.Top+screen.Height*.78,screen.Width*.275,screen.Height*.22);
        }
        public long? Counter(){
            if(Offline || (!LiveTitle&&!LiveTime))return null;
            var anchor=Row.FindAll(c=>c.Role==40 && c.Value=="本场点赞");
            if(anchor.Count!=1)return null;
            var icon=anchor[0].Box;
            Row.RemoveAll(c=>Math.Abs(c.Box.Top+c.Box.Height*.5-icon.Top-icon.Height*.5)>Math.Max(6,icon.Height*.65));
            Row.Sort((x,y)=>x.Box.Left.CompareTo(y.Box.Left));
            int k=Row.FindIndex(c=>c.Value=="本场点赞");
            if(k<2||k+3>=Row.Count)return null;
            var roles=new int[6];var boxes=new Rect[6];var names=new string[6];
            for(int i=0;i<6;i++){
                Cell x=Row[k+i-2];roles[i]=x.Role;boxes[i]=x.Box;names[i]=x.Value;
            }
            return StripTotal(names,roles,boxes,Screen,true);
        }
    }
    static int inspected=0;
    // Walk only the two UI strips, regardless of whether Chrome flattens
    // them or wraps the icon + value in a group. No text from the message
    // panel, inputs, links, viewer list, games or activity area is needed.
    static void TopBar(IAccessible a,int depth,Header strip){
        if(a==null||depth>10||++inspected>490)return;
        Budget();
        var b=Bounds(a);
        if(b.IsEmpty||(!strip.Bar.IntersectsWith(b)&&!strip.Footer.IntersectsWith(b)))return;
        int role=Convert.ToInt32(a.get_accRole(0));
        if(role==40||role==41||role==43){
            if((Convert.ToInt32(a.get_accState(0))&0x18000)!=0)return;
            if(!strip.Screen.IntersectsWith(b)||b.Height>100)return;
            var name=(a.get_accName(0)??"").Trim();
            if(strip.Footer.IntersectsWith(b)){
                if(Regex.IsMatch(name,@"^\d{1,3}:\d\d:\d\d\s*关播$"))strip.LiveTime=true;
                if(name=="开始直播"||name=="已下播"||name=="直播已结束")strip.Offline=true;
            }
            if(strip.Bar.IntersectsWith(b)){
                if(role==41 && name.EndsWith("正在直播",StringComparison.Ordinal))strip.LiveTitle=true;
                if(role==40 && (name=="在线观众"||name=="本场点赞"||name=="本场音浪") ||
                    role==41 && (Parse(name).Type==Kind.Count || Regex.IsMatch(name,@"^[0-9.,]+[万亿]\+?$")))
                    strip.Row.Add(new Cell{Role=role,Value=name,Box=b});
            }
            return;
        }
        if(role==42||role==30||role==33||role==34||role==35||role==36)return;
        int count=a.accChildCount;
        if(count<1||count>500)return;
        int got;var items=new object[count];
        if(AccessibleChildren(a,0,count,items,out got)<0||got!=count)return;
        foreach(var o in items)if(o is IAccessible)TopBar((IAccessible)o,depth+1,strip);
    }
    static int headerFlags=0;
    static long? MainStrip(IntPtr main){
        ScreenBox outer;
        if(!GetWindowRect(main,out outer)||outer.right-outer.left<480||outer.bottom-outer.top<300)return null;
        var screen=new Rect(outer.left,outer.top,outer.right-outer.left,outer.bottom-outer.top);
        var views=new List<IntPtr>();
        EnumChildWindows(main,delegate(IntPtr h,IntPtr arg){
            var cls=new StringBuilder(96);GetClassName(h,cls,96);
            int pid;GetWindowThreadProcessId(h,out pid);
            if(cls.ToString()=="Chrome_RenderWidgetHostHWND" && allowed.Contains(pid) && IsWindowVisible(h))views.Add(h);
            return true;
        },IntPtr.Zero);
        views.Reverse();
        foreach(var h in views){
            Budget();
            Guid id=typeof(IAccessible).GUID;IAccessible root;
            if(AccessibleObjectFromWindow(h,0xfffffffc,ref id,out root)!=0)continue;
            var strip=new Header(screen);
            TopBar(root,0,strip);
            if(strip.LiveTime)headerFlags|=1;
            if(strip.LiveTitle)headerFlags|=2;
            if(strip.Row.Exists(c=>c.Value=="本场点赞"))headerFlags|=4;
            if(strip.Row.Exists(c=>c.Value=="在线观众"))headerFlags|=8;
            if(strip.Row.Exists(c=>c.Value=="本场音浪"))headerFlags|=16;
            if(strip.Row.Exists(c=>c.Role==41))headerFlags|=32;
            long? value=strip.Counter();
            if(value.HasValue && !IsIconic(main) && IsWindowVisible(main) && IsWindowVisible(h))return value;
        }
        return null;
    }
    static long? Read() {
        timer.Start();
        foreach(Process p in Process.GetProcessesByName(App)) using(p) allowed.Add(p.Id);
        if(allowed.Count==0)return null;
        var windows = new List<Tuple<IntPtr,int,bool>>();
        if(!EnumWindows(delegate(IntPtr h,IntPtr tag) {
            int pid;GetWindowThreadProcessId(h,out pid);
            if(!allowed.Contains(pid)||!IsWindowVisible(h)||IsIconic(h))return true;
            var buf=new StringBuilder(72);
            if(GetWindowText(h,buf,buf.Capacity)<=0)return true;
            string title=buf.ToString();
            if(title==App || DataWindows.Contains(title))windows.Add(Tuple.Create(h,pid,title!=App));
            return true;
        },IntPtr.Zero))return null;
        // Avoid starting a second UI Automation traversal of the live
        // message pane while StudioPanel is waiting for its snapshot.
        Note("window-count-"+windows.Count);
        long? counter=null;
        int valid=0;
        foreach(var window in windows){
            if(window.Item3)continue;
            Budget();
            long? n=MainStrip(window.Item1);
            if(n.HasValue){valid++;counter=n;}
        }
        if(valid!=1)Note("unavailable-"+headerFlags+"-"+inspected);
        return valid==1?counter:null;
    }
    static Node Group(string text,params Node[] children) {
        Node p=Parse(text);foreach(Node child in children)p.Add(child);return p;
    }
    static bool Check(long? expected,params Node[] children) {
        var sample=new Sample();
        sample.Scan(Group("",children),1,false,true);
        return sample.Result()==expected;
    }
    static bool Tests(){
        Node live=Parse("结束直播"), data=Parse("本场数据"), key=Parse("点赞次数："), num=Parse("12,345");
        Node doc=Group("",live,data,key,num,Parse("在线人数"),Parse("互动消息"),Parse("本场点赞 123"));
        doc.Type=Kind.Document;
        key.Box=new Rect(4,5,70,20);num.Box=new Rect(80,6,61,19);
        if(!Check(12345,doc))return false;
        Node pair=Group("",key,num);
        if(!Check(12345,live,data,pair) || !Check(12345,live,data,Group("",num,key)) ||
           !Check(12345,live,Group("",data,key,num)) ||
           !Check(0,live,data,Parse("本场点赞：0")) || !Check(564,live,data,Parse("５６４本场点赞")) ||
           !Check(12345,live,data,pair,Parse("总点赞数 12345 次")) ||
           !Check(null,live,data,pair,Parse("累计点赞：12346")) ||
           !Check(null,live,Parse("开始直播"),data,pair) || !Check(null,data,pair) ||
           !Check(null,live,pair) || !Check(null,live,data,Group("互动消息",pair)) ||
           !Check(null,live,data,Group("",Parse("历史数据"),pair)) ||
           !Check(null,live,data,Group("直播回放",Parse("本场点赞:72"))) ||
           !Check(null,live,data,Group("",key,num,Parse("888"))) ||
           !Check(null,live,data,Group("",Parse("本场点赞 5"),Parse("万"))))return false;
        foreach(string s in new[]{"点赞人数 123","总点赞数：12人","1.2万本场点赞","点赞数 5W","本场点赞120w",
            "本场点赞 -3","每分钟点赞数 90","本场点赞 30.0","1234","直播间点赞 233","昨日累计点赞 543",
            "我说点赞数:123","点赞次数 1,23","总点赞数 9 000","点赞数 9007199254740992","总点赞数 12+",
            "本场点赞 ①","累计点赞 1²"})
            if(!Check(null,live,data,Parse(s)))return false;
        num.Box=new Rect(301,5,62,21);
        return Check(null,live,data,pair);
    }
    [STAThread]
    static int Main(string[] args) {
        long? total=null;
        int code=0;
        try {
            if(args.Length==0){SetProcessDPIAware();total=SampleWithBackoff();}
            else if(args.Length==1 && args[0]=="--self-test")code=Tests()&&ValidStrip()?0:1;
            else code=2;
        } catch(Exception e){if(args.Length!=0)code=1;else Note("paused-"+e.GetType().Name+"-"+inspected);}
        Console.WriteLine("{\"total\":"+(total.HasValue?total.Value.ToString(CultureInfo.InvariantCulture):"null")+"}");
        return code;
    }
}

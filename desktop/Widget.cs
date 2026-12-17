// A separate WPF surface. WebView2 renders into the transparent visual tree, so
// neither screenshots nor image data cross the pipes to the plugin host.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

sealed class Widget : Window
{
    const int GWL_EXSTYLE = -20, WS_EX_TRANSPARENT = 32, WS_EX_TOOLWINDOW = 128;
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd, int index, int value);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out PointXY point);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr handle, out RectXY rect);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int w, int h, uint flags);
    [StructLayout(LayoutKind.Sequential)] struct PointXY { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct RectXY { public int Left, Top, Right, Bottom; }

    readonly WebView2CompositionControl view = new WebView2CompositionControl();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
    readonly DispatcherTimer motion = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(16) };
    readonly Dictionary<string, object> options;
    readonly Dictionary<string, object> state;
    readonly Dictionary<string, object> pending = new Dictionary<string, object>();
    readonly string url;
    readonly string prefix;
    readonly bool camera;
    IntPtr handle;
    bool initialized, stopping, through;
    PointXY cursor;
    RectXY origin;

    static void Post(string message)
    {
        try { Console.Out.WriteLine(message); Console.Out.Flush(); }
        catch (IOException) { Environment.Exit(0); }
    }

    [STAThread]
    static void Main()
    {
        Console.SetIn(new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)));
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)));
        try
        {
            var line = Console.ReadLine();
            if (line == null) return;
            var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
            var serializer = new JavaScriptSerializer { MaxJsonLength = 8000000 };
            var widget = new Widget(serializer.Deserialize<Dictionary<string, object>>(line));
            app.DispatcherUnhandledException += (s, e) => { e.Handled = true; widget.Fail("window"); };
            app.Run(widget);
        }
        catch { Post("{\"type\":\"failed\",\"code\":\"startup\"}"); }
    }

    Widget(Dictionary<string, object> init)
    {
        options = init;
        state = (Dictionary<string, object>)init["state"];
        camera = (bool)init["camera"];
        url = (string)init["url"];
        prefix = new Uri(url).GetLeftPart(UriPartial.Authority) + "/yumechat/";
        Title = camera ? "YumeChat Face Tracking" : "YumeChat Live2D";
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        AllowsTransparency = true;
        Background = Brushes.Transparent;
        ShowInTaskbar = false;
        ShowActivated = camera;
        Topmost = true;
        Width = 360;
        Height = 520;
        view.DefaultBackgroundColor = System.Drawing.Color.Transparent;
        view.AllowExternalDrop = false;
        Content = view;
        SourceInitialized += (s, e) => {
            handle = new WindowInteropHelper(this).Handle;
            Apply(state);
            var area = SystemParameters.WorkArea;
            Left = Math.Max(area.Left, camera ? area.Left + (area.Width - Width)/2 : area.Right - Width - 32);
            Top = Math.Max(area.Top, camera ? area.Top + (area.Height - Height)/2 : area.Bottom - Height - 18);
        };
        Loaded += Start;
        Closed += (s, e) => {
            stopping = true;
            motion.Stop();
            view.Dispose();
            Post("{\"type\":\"closed\"}");
        };
        motion.Tick += (s, e) => {
            PointXY now;
            if (through || GetAsyncKeyState(1) >= 0 || !GetCursorPos(out now)) { motion.Stop(); return; }
            SetWindowPos(handle, IntPtr.Zero, origin.Left + now.X - cursor.X,
                origin.Top + now.Y - cursor.Y, 0, 0, 0x0015);
        };
    }

    void Fail(string code)
    {
        if (stopping) return;
        Post(json.Serialize(new { type = "failed", code }));
        Close();
    }

    void Apply(Dictionary<string, object> patch)
    {
        object value;
        if (patch.TryGetValue("width", out value)) Width = Convert.ToDouble(value);
        if (patch.TryGetValue("height", out value)) Height = Convert.ToDouble(value);
        if (patch.TryGetValue("opacity", out value)) Opacity = Convert.ToDouble(value);
        if (patch.TryGetValue("topmost", out value)) Topmost = (bool)value;
        if (patch.TryGetValue("clickThrough", out value))
        {
            through = (bool)value;
            var style = GetWindowLong(handle, GWL_EXSTYLE) | WS_EX_TOOLWINDOW;
            SetWindowLong(handle, GWL_EXSTYLE, through ? style | WS_EX_TRANSPARENT : style & ~WS_EX_TRANSPARENT);
        }
    }

    async void Start(object sender, RoutedEventArgs args)
    {
        string phase = "runtime";
        try
        {
            var reader = new Thread(ReadInput) { IsBackground = true };
            reader.Start();
            var env = await CoreWebView2Environment.CreateAsync(null, (string)options["profile"],
                new CoreWebView2EnvironmentOptions("--disable-background-networking --no-first-run --disable-component-update"));
            phase = "view";
            await view.EnsureCoreWebView2Async(env);
            if (stopping) return;
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.NewWindowRequested += (s, e) => { e.Handled = true; };
            // Never grant automatically. The runtime can prompt only on the camera
            // page after a real user gesture, with no remembered permission.
            core.PermissionRequested += (s, e) => {
                e.State = CoreWebView2PermissionState.Deny;
                e.SavesInProfile = false;
                Uri origin;
                if (camera && !stopping && core.Source == url && e.IsUserInitiated &&
                    e.PermissionKind == CoreWebView2PermissionKind.Camera &&
                    Uri.TryCreate(e.Uri, UriKind.Absolute, out origin) &&
                    origin.GetLeftPart(UriPartial.Authority) == new Uri(url).GetLeftPart(UriPartial.Authority))
                {
                    e.State = CoreWebView2PermissionState.Default;
                }
            };
            core.FrameCreated += (s, e) => {
                e.Frame.PermissionRequested += (frame, request) => {
                    request.State = CoreWebView2PermissionState.Deny;
                    request.Handled = true;
                };
            };
            core.DownloadStarting += (s, e) => { e.Cancel = true; };
            core.NavigationStarting += (s, e) => { e.Cancel = e.Uri != url; };
            core.FrameNavigationStarting += (s, e) => { e.Cancel = true; };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, e) => {
                var uri = e.Request.Uri;
                if (uri.StartsWith(prefix, StringComparison.Ordinal))
                    e.Request.Headers.SetHeader("X-Yume-Session", (string)options["token"]);
                else if (!uri.StartsWith("blob:", StringComparison.Ordinal) && !uri.StartsWith("data:", StringComparison.Ordinal))
                    e.Response = env.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.WebMessageReceived += (s, e) => {
                if (e.Source != url || stopping) return;
                var data = e.WebMessageAsJson;
                if (data.Length > 32768) return;
                if (data == "\"drag\"")
                {
                    if (!through && GetAsyncKeyState(1) < 0 && GetCursorPos(out cursor) && GetWindowRect(handle, out origin))
                        motion.Start();
                    return;
                }
                Post("{\"type\":\"control\",\"data\":" + data + "}");
            };
            core.ProcessFailed += (s, e) => {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) Fail("renderer");
            };
            core.NavigationCompleted += (s, e) => {
                if (stopping) return;
                if (!e.IsSuccess || e.HttpStatusCode != 200) { Fail("navigation"); return; }
                initialized = true;
                if (pending.Count > 0) core.PostWebMessageAsJson(json.Serialize(pending));
                pending.Clear();
                Post("{\"type\":\"open\"}");
            };
            phase = "bridge";
            pending.Clear();
            string script = @"(() => {
                if (window.top !== window || location.href !== " + json.Serialize(url) + @") return;
                let state = " + json.Serialize(state) + @";
                const handlers = new Set(), bridge = window.chrome.webview;
                Object.defineProperty(window, 'yumeDesktop', {value: Object.freeze({
                    getState: () => state,
                    onState(fn) { handlers.add(fn); return () => handlers.delete(fn) },
                    control(data) { bridge.postMessage(data?.action === 'drag' ? 'drag' : data) }
                })});
                bridge.addEventListener('message', ({data}) => {
                    state = {...state, ...data};
                    for (const fn of handlers) {
                        try { fn(state, data) } catch { /* isolate listeners */ }
                    }
                });
            })()";
            await core.AddScriptToExecuteOnDocumentCreatedAsync(script);
            core.Navigate(url);
        }
        catch { Fail(phase); }
    }

    void ReadInput()
    {
        try
        {
            while (true)
            {
                var line = Console.ReadLine();
                if (line == null || line == "close") break;
                Dispatcher.BeginInvoke(new Action(() => {
                    if (stopping) return;
                    var patch = json.Deserialize<Dictionary<string, object>>(line);
                    if (!initialized)
                    {
                        foreach (var pair in patch)
                        {
                            state[pair.Key] = pair.Value;
                            pending[pair.Key] = pair.Value;
                        }
                    }
                    Apply(patch);
                    if (initialized) view.CoreWebView2.PostWebMessageAsJson(line);
                }));
            }
        }
        catch (IOException) { }
        Dispatcher.BeginInvoke(new Action(() => { if (!stopping) Close(); }));
    }
}

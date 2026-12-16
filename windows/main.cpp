#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <shlobj.h>
#include <wrl.h>
#include <string>
#include <cmath>
#include <WebView2.h>
using namespace Microsoft::WRL;
using namespace std;
HWND app, eye;
NOTIFYICONDATA tray{};
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> web;
bool testing=false;
#include "photos.h"
constexpr auto origin=L"https://peeker.invalid/";
constexpr UINT TRAY=WM_APP+1;
void quit(int code){
    Shell_NotifyIcon(NIM_DELETE,&tray);
    if(controller) controller->Close();
    PostQuitMessage(code);
}
void error(const wchar_t* message){
    if(!testing)MessageBox(app,message,L"Peeker",MB_ICONERROR);
    quit(1);
}
void show(){
    ShowWindow(app,SW_RESTORE);
    SetForegroundWindow(app);
}
void resize(){
    RECT rc; GetClientRect(app,&rc);
    if(controller)controller->put_Bounds(rc);
}
unsigned long long eyeSequence=0;
bool eyeActive=false;
void syncEye(bool show){
    if(show){
        SetLayeredWindowAttributes(eye,0,255,LWA_ALPHA);
        SetWindowPos(eye,HWND_TOPMOST,(GetSystemMetrics(SM_CXSCREEN)-64)/2,28,64,32,SWP_NOACTIVATE|SWP_SHOWWINDOW);
        UpdateWindow(eye);
        SetTimer(eye,1,40,nullptr);
        SetTimer(eye,2,500,nullptr);
    }else{
        KillTimer(eye,1);KillTimer(eye,2);ShowWindow(eye,SW_HIDE);
    }
    web->PostWebMessageAsString((L"eye:"+to_wstring(eyeSequence)+(IsWindowVisible(eye)?L":on":L":off")).c_str());
}
LRESULT CALLBACK EyeProc(HWND w,UINT m,WPARAM a,LPARAM b){
    if(m==WM_LBUTTONDOWN){if(web)web->PostWebMessageAsString((L"dismiss:"+to_wstring(eyeSequence)).c_str());return 0;}
    if(m==WM_TIMER&&a==2){
        if(eyeActive&&!IsWindowVisible(w))syncEye(true);
        return 0;
    }
    if(m==WM_TIMER){
        SetLayeredWindowAttributes(w,0, BYTE(185+70*sin(GetTickCount64()/225.)),LWA_ALPHA);return 0;
    }
    if(m==WM_PAINT){
        PAINTSTRUCT ps;auto dc=BeginPaint(w,&ps);
        auto brush=CreateSolidBrush(RGB(237,44,66));
        FillRect(dc,&ps.rcPaint,brush);DeleteObject(brush);
        SelectObject(dc,GetStockObject(WHITE_BRUSH));
        Ellipse(dc,19,3,45,29);
        SelectObject(dc,GetStockObject(BLACK_BRUSH));Ellipse(dc,25,9,39,23);
        EndPaint(w,&ps);return 0;
    }
    return DefWindowProc(w,m,a,b);
}
LRESULT CALLBACK Proc(HWND w,UINT m,WPARAM a,LPARAM b){
    if(m==photos::reply){
        unique_ptr<wstring> msg((wstring*)b);
        if(web)web->PostWebMessageAsString(msg->c_str());
        return 0;
    }
    if(m==photos::pick){
        unique_ptr<photos::Job> job((photos::Job*)b);
        photos::choose(move(*job));return 0;
    }
    if((m==WM_CLOSE||(m==WM_SIZE&&a==SIZE_MINIMIZED))&&web)web->PostWebMessageAsString(L"hidden");
    if(m==WM_SIZE){if(a!=SIZE_MINIMIZED)resize();return 0;}
    if(m==WM_CLOSE){ShowWindow(w,SW_HIDE);return 0;}
    if(m==TRAY){
        if(b==WM_LBUTTONUP)show();
        if(b==WM_RBUTTONUP){
            auto menu=CreatePopupMenu();
            AppendMenu(menu,0,1,L"打开 Peeker");
            AppendMenu(menu,0,2,L"开始 / 停止监测");
            AppendMenu(menu,0,5,L"告警历史记录");
            AppendMenu(menu,0,6,L"打开抓拍文件夹");
            AppendMenu(menu,0,4,L"关于 Peeker Lite 和第三方许可");
            AppendMenu(menu,0,3,L"退出");
            POINT p;GetCursorPos(&p);SetForegroundWindow(w);
            int id=TrackPopupMenu(menu,TPM_RETURNCMD|TPM_RIGHTBUTTON,p.x,p.y,0,w,nullptr);
            DestroyMenu(menu);
            if(id==1)show();
            if(id==2&&web)web->PostWebMessageAsString(L"toggle");
            if(id==5&&web){show();web->PostWebMessageAsString(L"history");}
            if(id==6&&web)web->PostWebMessageAsString(L"folder");
            if(id==4){show();if(web)web->PostWebMessageAsString(L"about");}
            if(id==3)quit(0);
        }
        return 0;
    }
    if(m==WM_TIMER&&testing){quit(3);return 0;}
    if(m==WM_APP+2){show();return 0;}
    return DefWindowProc(w,m,a,b);
}
void setup(ICoreWebView2Environment* env){
    EventRegistrationToken token{};
    ComPtr<ICoreWebView2Settings> settings;
    web->get_Settings(&settings);
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    web->AddWebResourceRequestedFilter(L"https://peeker.invalid/*",COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    web->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(
        [env](auto*,ICoreWebView2WebResourceRequestedEventArgs* args)->HRESULT{
            ComPtr<ICoreWebView2WebResourceRequest> req;
            args->get_Request(&req);
            LPWSTR uri=nullptr; req->get_Uri(&uri);
            bool page=uri&&wcscmp(uri,origin)==0;CoTaskMemFree(uri);
            auto r=FindResource(nullptr,MAKEINTRESOURCE(102),RT_RCDATA);
            ComPtr<IStream> stream;
            if(page)stream.Attach(SHCreateMemStream((BYTE*)LockResource(LoadResource(nullptr,r)),SizeofResource(nullptr,r)));
            ComPtr<ICoreWebView2WebResourceResponse> resp;
            env->CreateWebResourceResponse(stream.Get(),page?200:404,page?L"OK":L"Not Found",
                L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store",&resp);
            return args->put_Response(resp.Get());
        }).Get(),&token);
    web->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](auto*,ICoreWebView2NavigationStartingEventArgs* a)->HRESULT{
            LPWSTR s=nullptr;a->get_Uri(&s);bool ok=s&&wcscmp(s,origin)==0;CoTaskMemFree(s);
            return a->put_Cancel(!ok);
        }).Get(),&token);
    web->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(
        [](auto*,ICoreWebView2WebMessageReceivedEventArgs* a)->HRESULT{
            LPWSTR str=nullptr;if(FAILED(a->TryGetWebMessageAsString(&str)))return S_OK;
            wstring msg(str);CoTaskMemFree(str);
            if(msg.rfind(L"photo:",0)==0)photos::request(msg);
            if(msg.rfind(L"alert:",0)==0||msg.rfind(L"clear:",0)==0){
                auto seq=wcstoull(msg.c_str()+6,nullptr,10);
                if(seq>eyeSequence){
                    eyeSequence=seq;
                    eyeActive=msg[0]==L'a';
                    syncEye(eyeActive);
                }
            }
            if(!testing&&(msg==L"notice"||msg==L"testNotice")){
                tray.uFlags=NIF_INFO;tray.dwInfoFlags=NIIF_INFO|NIIF_NOSOUND;
                wcscpy_s(tray.szInfoTitle,L"Peeker · 屏幕提醒");
                wcscpy_s(tray.szInfo,msg==L"notice"?L"检测到另一张脸持续朝向屏幕。":L"这是一条测试通知。");
                Shell_NotifyIcon(NIM_MODIFY,&tray);
            }
            if(testing){
                if(msg==L"hideEyeTest")ShowWindow(eye,SW_HIDE);
                if(msg==L"checkEyeOn"&&!IsWindowVisible(eye))quit(7);
                if(msg==L"checkEyeOff"&&IsWindowVisible(eye))quit(8);
                if(msg.rfind(L"fail:",0)==0)
                    wofstream(photos::store.config.parent_path()/L"test.log")<<msg;
                if(msg==L"ready")web->ExecuteScript(L"selfTest().catch(e=>send('fail:'+e))",nullptr);
                if(msg==L"pass")quit(IsWindowVisible(eye)?0:4);
                if(msg.find(L"fail:")==0)quit(2);
            }
            return S_OK;
        }).Get(),&token);
    resize();web->Navigate(origin);
}
int WINAPI wWinMain(HINSTANCE h,HINSTANCE,LPWSTR cmd,int){
    testing=wcscmp(cmd,L"--self-test")==0;
    const auto cls=testing?L"PeekerTestHost":L"PeekerLiteHost";
    HANDLE guard=CreateMutex(nullptr,FALSE,cls);
    if(GetLastError()==ERROR_ALREADY_EXISTS){PostMessage(FindWindow(cls,nullptr),WM_APP+2,0,0);return 0;}
    CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED);
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    WNDCLASS wc{};wc.hInstance=h;wc.lpszClassName=cls;wc.lpfnWndProc=Proc;
    wc.hIcon=LoadIcon(h,MAKEINTRESOURCE(101));wc.hCursor=LoadCursor(nullptr,IDC_ARROW);
    RegisterClass(&wc);
    app=CreateWindow(cls,L"Peeker Lite · 屏幕防窥",WS_OVERLAPPEDWINDOW,CW_USEDEFAULT,CW_USEDEFAULT,
        min(1180,GetSystemMetrics(SM_CXSCREEN)),min(900,GetSystemMetrics(SM_CYSCREEN)-60),nullptr,nullptr,h,nullptr);
    wc.lpszClassName=L"PeekerEye";wc.lpfnWndProc=EyeProc;RegisterClass(&wc);
    eye=CreateWindowEx(WS_EX_NOACTIVATE|WS_EX_TOPMOST|WS_EX_TOOLWINDOW|WS_EX_LAYERED,wc.lpszClassName,L"",WS_POPUP,0,0,64,32,nullptr,nullptr,h,nullptr);
    SetWindowRgn(eye,CreateEllipticRgn(0,0,64,32),TRUE);
    SetLayeredWindowAttributes(eye,0,255,LWA_ALPHA);
    tray.cbSize=sizeof(tray);tray.hWnd=app;tray.uID=1;tray.uFlags=NIF_MESSAGE|NIF_ICON|NIF_TIP;
    tray.uCallbackMessage=TRAY;tray.hIcon=wc.hIcon;wcscpy_s(tray.szTip,L"Peeker Lite");
    if(!Shell_NotifyIcon(NIM_ADD,&tray))return 5;
    if(!testing)show();else SetTimer(app,42,45000,nullptr);
    wchar_t folder[MAX_PATH];SHGetFolderPath(nullptr,CSIDL_LOCAL_APPDATA,nullptr,0,folder);
    wstring profile=wstring(folder)+(testing?L"\\PeekerLite\\Test":L"\\PeekerLite\\WebView");
    auto config=filesystem::path(profile).parent_path();
    if(testing)config=filesystem::temp_directory_path()/(L"Peeker 抓拍 "+to_wstring(GetTickCount64()));
    error_code ec;
    filesystem::create_directories(config,ec);
    if(testing&&(ec||!filesystem::is_empty(config)))return 6;
    photos::start(config);
    HRESULT hr=CreateCoreWebView2EnvironmentWithOptions(nullptr,profile.c_str(),nullptr,
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
        [](HRESULT result,ICoreWebView2Environment* env)->HRESULT{
            if(FAILED(result)||!env){error(L"请检查 Microsoft Edge WebView2 Runtime 是否可用。");return S_OK;}
            ComPtr<ICoreWebView2Environment> keep=env;
            return env->CreateCoreWebView2Controller(app,Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                [keep](HRESULT result,ICoreWebView2Controller* c)->HRESULT{
                    if(FAILED(result)||!c){error(L"无法创建 WebView2 窗口");return S_OK;}
                    controller=c;c->get_CoreWebView2(&web);setup(keep.Get());return S_OK;
                }).Get());
        }).Get());
    if(FAILED(hr))error(L"需要 Microsoft Edge WebView2 Runtime。");
    MSG msg{};while(GetMessage(&msg,nullptr,0,0)>0){TranslateMessage(&msg);DispatchMessage(&msg);}
    photos::stop();
    if(testing){
        filesystem::remove(config/L"capture.dat",ec);
        if(!msg.wParam)filesystem::remove(config/L"test.log",ec);
        filesystem::remove(config,ec);
    }
    web.Reset();controller.Reset();CloseHandle(guard);CoUninitialize();return (int)msg.wParam;
}

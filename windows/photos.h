#pragma once
#include <filesystem>
#include <fstream>
#include <regex>
#include <sstream>
#include <thread>
#include <mutex>
#include <condition_variable>
#include <deque>
#include <wincodec.h>
#include <wincrypt.h>
#pragma comment(lib,"windowscodecs")
#pragma comment(lib,"crypt32")
#pragma comment(lib,"uuid")

namespace photos {
namespace fs=std::filesystem;
constexpr UINT reply=WM_APP+10, pick=WM_APP+11;
using Bytes=vector<BYTE>;
void check(bool ok){if(!ok)throw runtime_error("photo");}
void com(HRESULT hr){check(SUCCEEDED(hr));}

wstring base64(const BYTE* data,DWORD size){
    DWORD n=0, flags=CRYPT_STRING_BASE64|CRYPT_STRING_NOCRLF;
    check(CryptBinaryToString(data,size,flags,nullptr,&n));
    wstring result(n,0);
    check(CryptBinaryToString(data,size,flags,result.data(),&n));
    result.resize(n);
    return result;
}
wstring thumbnail(const Bytes& bytes){
    ComPtr<IWICImagingFactory> factory;
    com(CoCreateInstance(CLSID_WICImagingFactory,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&factory)));
    ComPtr<IStream> input;
    input.Attach(SHCreateMemStream(bytes.data(),(UINT)bytes.size()));
    check(input.Get()!=nullptr);
    ComPtr<IWICBitmapDecoder> decoder;
    com(factory->CreateDecoderFromStream(input.Get(),nullptr,WICDecodeMetadataCacheOnDemand,&decoder));
    ComPtr<IWICBitmapFrameDecode> frame;
    com(decoder->GetFrame(0,&frame));
    UINT w,h;
    com(frame->GetSize(&w,&h));
    check(w&&h&&uint64_t(w)*h<=64000000);
    double scale=min(1.,320./max(w,h));
    w=max(1u,UINT(w*scale));h=max(1u,UINT(h*scale));
    ComPtr<IWICBitmapScaler> scaler;
    com(factory->CreateBitmapScaler(&scaler));
    com(scaler->Initialize(frame.Get(),w,h,WICBitmapInterpolationModeFant));
    ComPtr<IStream> output;
    com(CreateStreamOnHGlobal(nullptr,TRUE,&output));
    ComPtr<IWICBitmapEncoder> encoder;
    com(factory->CreateEncoder(GUID_ContainerFormatJpeg,nullptr,&encoder));
    com(encoder->Initialize(output.Get(),WICBitmapEncoderNoCache));
    ComPtr<IWICBitmapFrameEncode> dest;
    com(encoder->CreateNewFrame(&dest,nullptr));
    com(dest->Initialize(nullptr));
    com(dest->SetSize(w,h));
    auto format=GUID_WICPixelFormat24bppBGR;
    com(dest->SetPixelFormat(&format));
    com(dest->WriteSource(scaler.Get(),nullptr));
    com(dest->Commit());com(encoder->Commit());
    STATSTG stat{};
    com(output->Stat(&stat,STATFLAG_NONAME));
    Bytes data(stat.cbSize.LowPart);
    com(output->Seek({},STREAM_SEEK_SET,nullptr));
    com(output->Read(data.data(),(ULONG)data.size(),nullptr));
    return base64(data.data(),(DWORD)data.size());
}

// JPEG comment distinguishes our captures from similarly named user files.
constexpr char marker[]="\xff\xd8\xff\xfe\x00\x0cPeekerLite";
const wregex nameRule(LR"(Peeker_(\d{4})(\d{2})(\d{2})_\d{6}_\d{3}(_\d+)?\.jpg)");
bool plain(const fs::path& p,bool dir){
    auto a=GetFileAttributes(p.c_str());
    return a!=INVALID_FILE_ATTRIBUTES&&!(a&FILE_ATTRIBUTE_REPARSE_POINT)&&bool(a&FILE_ATTRIBUTE_DIRECTORY)==dir;
}
bool ours(const fs::path& p){
    if(!plain(p,false))return false;
    char head[sizeof(marker)-1];
    return ifstream(p,ios::binary).read(head,sizeof head)&&!memcmp(head,marker,sizeof head);
}
wstring day(const wstring& id){
    wsmatch m;
    check(regex_match(id,m,nameRule));
    return m[1].str()+L"-"+m[2].str()+L"-"+m[3].str();
}
struct Store {
    fs::path config,root;
    bool enabled=false;
    void load(){

        ifstream f(config,ios::binary);
        if(!f)return;
        wchar_t buf[32768]{};
        f.read((char*)buf,sizeof(buf)-sizeof(wchar_t));
        if((buf[0]==L'0'||buf[0]==L'1')&&fs::path(buf+1).is_absolute()){
            root=buf+1;enabled=buf[0]==L'1';
        }
    }
    void configure(const fs::path& path,bool on){
        check(path.is_absolute());
        if(on||path!=root){
            check(plain(path,true)&&GetDriveType(path.root_path().c_str())!=DRIVE_REMOTE);
            auto probe=path/(L".peeker-"+to_wstring(GetCurrentProcessId())+L"-"+to_wstring(GetTickCount64()));
            auto handle=CreateFile(probe.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_TEMPORARY|FILE_FLAG_DELETE_ON_CLOSE,nullptr);
            check(handle!=INVALID_HANDLE_VALUE);
            CloseHandle(handle);
        }
        auto tmp=config;tmp+=L".tmp";
        auto value=(on?L"1":L"0")+path.wstring();
        ofstream f(tmp,ios::binary|ios::trunc);
        f.write((char*)value.data(),value.size()*sizeof(wchar_t));f.close();
        check(f.good()&&MoveFileEx(tmp.c_str(),config.c_str(),MOVEFILE_REPLACE_EXISTING));
        root=path;enabled=on;
    }
    fs::path resolve(const wstring& id){
        auto dir=root/day(id);
        check(plain(root,true)&&plain(dir,true)&&ours(dir/id));
        return dir/id;
    }
    wstring list(){
        if(root.empty())return {};
        check(plain(root,true));
        static const wregex date(LR"(\d{4}-\d{2}-\d{2})");
        wstring out;
        for(auto& d:fs::directory_iterator(root)){
            auto key=d.path().filename().wstring();
            if(!regex_match(key,date)||!plain(d.path(),true))continue;
            for(auto& f:fs::directory_iterator(d)){
                auto id=f.path().filename().wstring();
                if(regex_match(id,nameRule)&&day(id)==key&&ours(f.path()))out+=id+L"\n";
            }
        }
        return out;
    }
    wstring save(const wstring& data){
        check(enabled&&plain(root,true)&&data.size()<48000000);
        auto split=data.find(L'|');
        check(split==19);
        auto stem=L"Peeker_"+data.substr(0,split);
        auto dir=root/day(stem+L".jpg");
        fs::create_directory(dir);
        check(plain(dir,true));
        DWORD n=(DWORD)data.size();
        Bytes bytes(n);
        check(CryptStringToBinary(data.c_str()+split+1,0,CRYPT_STRING_BASE64,bytes.data(),&n,nullptr,nullptr));
        check(n>4&&bytes[0]==255&&bytes[1]==216&&bytes[n-2]==255&&bytes[n-1]==217);
        for(unsigned i=0;;++i){
            auto id=stem+(i?L"_"+to_wstring(i):L"")+L".jpg";
            auto path=dir/id;
            auto file=CreateFile(path.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
            if(file==INVALID_HANDLE_VALUE){if(GetLastError()==ERROR_FILE_EXISTS)continue;check(false);}
            DWORD count;
            bool ok=WriteFile(file,marker,sizeof(marker)-1,&count,nullptr)&&count==sizeof(marker)-1
                &&WriteFile(file,bytes.data()+2,n-2,&count,nullptr)&&count==n-2&&FlushFileBuffers(file);
            CloseHandle(file);
            if(!ok)DeleteFile(path.c_str());
            check(ok);
            return id;
        }
    }
    wstring run(const wstring& op,const wstring& arg){
        if(testing&&op==L"verify"){
            Store reopened;
            reopened.config=config;reopened.load();
            check(reopened.root==root&&reopened.enabled==enabled&&enabled);
            auto dir=root/L"2000-01-01";
            check(fs::create_directory(dir));
            auto id=L"Peeker_20000101_000000_000.jpg";
            ofstream(dir/id)<<"unrelated";
            bool refused=false;
            try{run(L"delete",id);}catch(...){refused=true;}
            check(refused&&list().empty()&&fs::remove(dir/id)&&fs::remove(dir));
            Store missing;
            missing.enabled=true;missing.root=dir;
            try{missing.save(L"");}catch(...){return {};}
            check(false);
        }
        if(op==L"state")return (enabled?L"1":L"0")+root.wstring();
        if(op==L"enable")configure(root,arg==L"1");
        else if(op==L"list")return list();
        else if(op==L"save")return save(arg);
        else if(op==L"open"){
            check(plain(root,true));
            check((INT_PTR)ShellExecute(nullptr,L"open",root.c_str(),nullptr,nullptr,SW_SHOW)>32);
        }else if(op==L"delete"){
            wistringstream lines(arg);
            wstring id,files;
            while(getline(lines,id)){
                auto file=resolve(id);
                if(testing){
                    check(DeleteFile(file.c_str()));
                    RemoveDirectory(file.parent_path().c_str());
                }else files+=file.wstring()+L'\0';
            }
            if(testing)return {};
            check(!files.empty());
            SHFILEOPSTRUCT job{};
            job.wFunc=FO_DELETE;job.pFrom=files.c_str();
            job.fFlags=FOF_ALLOWUNDO|FOF_NOCONFIRMATION|FOF_NOERRORUI|FOF_SILENT;
            check(!SHFileOperation(&job)&&!job.fAnyOperationsAborted);
        }else if(op==L"locate"){
            auto item=ILCreateFromPath(resolve(arg).c_str());
            check(item!=nullptr);
            auto hr=SHOpenFolderAndSelectItems(item,0,nullptr,0);
            ILFree(item);com(hr);
        }else if(op==L"thumb"||op==L"image"){
            auto path=resolve(arg);
            auto size=fs::file_size(path);
            check(size&&size<48000000);
            Bytes bytes((size_t)size);
            check(bool(ifstream(path,ios::binary).read((char*)bytes.data(),size)));
            return op==L"thumb"?thumbnail(bytes):base64(bytes.data(),(DWORD)size);
        }else check(false);
        return {};
    }
};


struct Job {wstring key,op,arg; fs::path picked;};
Store store;
mutex lockJobs;
condition_variable wake;
deque<Job> jobs;
thread io;
bool done=false;
void respond(wstring result){
    auto msg=new wstring(move(result));
    if(!PostMessage(app,reply,0,(LPARAM)msg))delete msg;
}
void start(fs::path folder){
    store.config=folder/L"capture.dat";
    io=thread([]{
        CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED);
        store.load();
        for(;;){
            unique_lock<mutex> lock(lockJobs);
            wake.wait(lock,[]{return done||!jobs.empty();});
            if(jobs.empty())break;
            Job j=move(jobs.front());jobs.pop_front();lock.unlock();
            try{
                if(!j.picked.empty())store.configure(j.picked,j.arg==L"1");
                auto value=j.picked.empty()?store.run(j.op,j.arg):L"1";
                respond(j.key+L"|ok|"+value);
            }catch(...){respond(j.key+L"|error|");}
        }
        CoUninitialize();
    });
}
void enqueue(Job j){
    lock_guard<mutex> lock(lockJobs);
    jobs.push_back(move(j));wake.notify_one();
}
void stop(){
    {lock_guard<mutex> lock(lockJobs);done=true;wake.notify_one();}
    io.join();
}
void choose(Job j){
    ComPtr<IFileOpenDialog> dialog;
    ComPtr<IShellItem> item;
    PWSTR path=nullptr;
    try{
        com(CoCreateInstance(CLSID_FileOpenDialog,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&dialog)));
        com(dialog->SetOptions(FOS_PICKFOLDERS|FOS_FORCEFILESYSTEM|FOS_PATHMUSTEXIST|FOS_DONTADDTORECENT));
        dialog->SetTitle(L"选择告警图片保存目录");
        HRESULT hr=dialog->Show(app);
        if(hr==HRESULT_FROM_WIN32(ERROR_CANCELLED)){respond(j.key+L"|ok|");return;}
        com(hr);com(dialog->GetResult(&item));com(item->GetDisplayName(SIGDN_FILESYSPATH,&path));
        j.picked=path;CoTaskMemFree(path);
        enqueue(move(j));
    }catch(...){respond(j.key+L"|error|");}
}
void request(const wstring& msg){
    auto a=msg.find(L'|'),b=msg.find(L'|',a+1);
    if(a>24||b==wstring::npos)return;
    Job j{msg.substr(0,a),msg.substr(a+1,b-a-1),msg.substr(b+1)};
    if(j.op==L"pick"){
        if(testing){j.picked=store.config.parent_path();enqueue(move(j));}
        else PostMessage(app,pick,0,(LPARAM)new Job(move(j)));
    }else enqueue(move(j));
}
}

using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates
$ErrorActionPreference='Stop'
$d=Join-Path $PSScriptRoot tls
if(Test-Path $d){throw 'Existing TLS directory, no overwrite.'}
New-Item -ItemType Directory $d | Out-Null
$ca=[RSA]::Create(3072)
$key=[RSA]::Create(2048)
$now=[DateTimeOffset]::UtcNow.AddMinutes(-10)
try {
    $req=[CertificateRequest]::new('CN=Peeker LAN 10.168.21.30 Root',$ca,'SHA256',[RSASignaturePadding]::Pkcs1)
    $req.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($true,$true,0,$true))
    $req.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::KeyCertSign,$true))
    $root=$req.CreateSelfSigned($now,$now.AddDays(366))
    $req=[CertificateRequest]::new('CN=10.168.21.30',$key,'SHA256',[RSASignaturePadding]::Pkcs1)
    $san=[SubjectAlternativeNameBuilder]::new()
    $san.AddIpAddress([ipaddress]'10.168.21.30')
    $req.CertificateExtensions.Add($san.Build())
    $req.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false,$false,0,$true))
    $oids=[OidCollection]::new()
    $null=$oids.Add([Oid]::new('1.3.6.1.5.5.7.3.1'))
    $req.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($oids,$false))
    $leaf=$req.Create($root,$now,$now.AddDays(365),[RandomNumberGenerator]::GetBytes(16))
    [IO.File]::WriteAllBytes("$d/Peeker-LAN.cer",$root.RawData)
    [IO.File]::WriteAllText("$d/server.pem",$leaf.ExportCertificatePem())
    [IO.File]::WriteAllText("$d/server.key",$key.ExportPkcs8PrivateKeyPem())
    $leaf.NotAfter
}finally{
    if($root){$root.Dispose()}
    $ca.Dispose()
    $key.Dispose()
}

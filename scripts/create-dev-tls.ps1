# Requiere PowerShell 7. No instala certificados en Windows ni Android.
$ErrorActionPreference = 'Stop'
$directory = Join-Path (Split-Path $PSScriptRoot -Parent) 'infra/tls/generated'
if (Test-Path $directory) { throw 'Ya existe generated. Se conservan las claves existentes.' }
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$caKey = [Security.Cryptography.RSA]::Create(3072)
$serverKey = [Security.Cryptography.RSA]::Create(3072)
try {
    $hash = [Security.Cryptography.HashAlgorithmName]::SHA256
    $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Comercio Desarrollo CA', $caKey, $hash, $padding)
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $false, 0, $true))
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign, $true))
    $start = [DateTimeOffset]::UtcNow.AddMinutes(-5)
    $ca = $request.CreateSelfSigned($start, $start.AddDays(365))
    $server = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost', $serverKey, $hash, $padding)
    $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddDnsName('localhost')
    $san.AddIpAddress([Net.IPAddress]::Parse('127.0.0.1'))
    $server.CertificateExtensions.Add($san.Build())
    $server.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true))
    $usage = [Security.Cryptography.OidCollection]::new()
    [void]$usage.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
    $server.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($usage, $true))
    $serial = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
    $certificate = $server.Create($ca, $start, $start.AddDays(90), $serial)
    [IO.File]::WriteAllText((Join-Path $directory 'ca.pem'), $ca.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $directory 'server.pem'), $certificate.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $directory 'server-key.pem'), $serverKey.ExportPkcs8PrivateKeyPem())
    Write-Host 'Certificados locales creados. No compartir server-key.pem.'
} finally {
    $caKey.Dispose()
    $serverKey.Dispose()
}

# PowerShell 7. Crea material separado de TLS público; no instala confianza global.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$destination = Join-Path $root 'infra/tls/bank-generated'
if (Test-Path $destination) { throw 'Ya existe bank-generated; no se sobrescriben claves.' }
$stage = Join-Path $root ('infra/tls/bank-stage-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$hash = [Security.Cryptography.HashAlgorithmName]::SHA256
$padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
$start = [DateTimeOffset]::UtcNow.AddMinutes(-5)

function New-Authority([string]$name) {
    $key = [Security.Cryptography.RSA]::Create(3072)
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$name", $key, $hash, $padding)
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true,$false,0,$true))
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign,$true))
    return @{ Key=$key; Certificate=$request.CreateSelfSigned($start,$start.AddDays(365)) }
}
function New-Leaf([string]$name, [string]$prefix, $authority, [bool]$client) {
    $key = [Security.Cryptography.RSA]::Create(3072)
    try {
        $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new("CN=$name",$key,$hash,$padding)
        $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false,$false,0,$true))
        $usage = [Security.Cryptography.OidCollection]::new()
        $oid = if ($client) { '1.3.6.1.5.5.7.3.2' } else { '1.3.6.1.5.5.7.3.1' }
        [void]$usage.Add([Security.Cryptography.Oid]::new($oid))
        $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($usage,$true))
        if (!$client) {
            $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
            $san.AddDnsName('bank')
            $request.CertificateExtensions.Add($san.Build())
        }
        $serial = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
        $certificate = $request.Create($authority.Certificate,$start,$start.AddDays(90),$serial)
        [IO.File]::WriteAllText((Join-Path $stage "$prefix.pem"),$certificate.ExportCertificatePem())
        [IO.File]::WriteAllText((Join-Path $stage "$prefix-key.pem"),$key.ExportPkcs8PrivateKeyPem())
    } finally { $key.Dispose() }
}
$serverCA = New-Authority 'Comercio Internal Server CA'
$clientCA = New-Authority 'Comercio Gateway Client CA'
try {
    New-Leaf 'bank' 'bank' $serverCA $false
    New-Leaf 'gateway' 'gateway-client' $clientCA $true
    [IO.File]::WriteAllText((Join-Path $stage 'server-ca.pem'),$serverCA.Certificate.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $stage 'client-ca.pem'),$clientCA.Certificate.ExportCertificatePem())
    $ticketKey = [Security.Cryptography.RSA]::Create(3072)
    try {
        [IO.File]::WriteAllText((Join-Path $stage 'tickets-private.pem'),$ticketKey.ExportPkcs8PrivateKeyPem())
        [IO.File]::WriteAllText((Join-Path $stage 'tickets-public.pem'),$ticketKey.ExportSubjectPublicKeyInfoPem())
    } finally { $ticketKey.Dispose() }
    # Both paths are fixed children of this project's infra/tls. Only this newly
    # generated directory is moved, never existing certificates.
    Move-Item -LiteralPath $stage -Destination $destination
    Write-Host 'Claves de Banco creadas. Los certificados públicos anteriores se conservan.'
} finally {
    $serverCA.Key.Dispose(); $clientCA.Key.Dispose()
}



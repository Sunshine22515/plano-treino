# Cria a chave que assina o .apk e a guarda nos segredos do GitHub. Rode uma vez só.
# O Android só atualiza um app por cima do outro se os dois tiverem a mesma assinatura.
# A chave e a senha ficam numa pasta fora do projeto e nunca aparecem na tela.
# Rodar de novo reaproveita a mesma chave, sem trocar nada.
param(
  [string]$Pasta = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Chave do Plano de Treino'),
  [string]$ArquivoCertificado = (Join-Path $PSScriptRoot 'certificado.txt'),
  # Só para testar o script: gera tudo, mas não envia nada ao GitHub.
  [switch]$Teste
)

$ErrorActionPreference = 'Stop'
# Sem isto, o PowerShell pode pôr caracteres invisíveis no começo do que envia ao gh.
$OutputEncoding = [Text.Encoding]::ASCII
$repositorio = 'Sunshine22515/plano-treino'
$openssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
$chave = Join-Path $Pasta 'chave.p12'
$arquivoSenha = Join-Path $Pasta 'senha.txt'

function Parar($mensagem) {
  Write-Host ''
  Write-Host "ERRO: $mensagem" -ForegroundColor Red
  exit 1
}

# O openssl escreve o andamento na saída de erros; o que vale é o código de saída.
function Rodar-OpenSsl([string[]]$argumentos) {
  $ErrorActionPreference = 'Continue'
  & $openssl $argumentos 2>$null
  if ($LASTEXITCODE -ne 0) { Parar "o openssl falhou ($($argumentos[0]))." }
}

if (-not (Test-Path $openssl)) { Parar 'não encontrei o openssl do Git.' }

$temChave = Test-Path $chave
$temSenha = Test-Path $arquivoSenha
if ($temChave -ne $temSenha) { Parar "a pasta está incompleta: $Pasta. Recupere a cópia de segurança." }

if (-not $Teste) {
  $segredos = gh secret list --repo $repositorio
  if ($LASTEXITCODE -ne 0) { Parar 'não consegui falar com o GitHub.' }
  # Trocar a chave obrigaria todos a desinstalar o app de novo.
  if (-not $temChave -and ($segredos -match 'ANDROID_CHAVE')) {
    Parar "o GitHub já tem uma chave, mas ela não está em $Pasta. Recupere a cópia de segurança."
  }
}

if (-not $temChave) {
  New-Item -ItemType Directory -Force $Pasta | Out-Null
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $env:SENHA_DA_CHAVE = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  $privada = Join-Path $Pasta 'privada.pem'
  $publica = Join-Path $Pasta 'publica.pem'
  try {
    # Vale por 30 anos, porque a chave precisa durar mais que o app.
    Rodar-OpenSsl @('req', '-x509', '-newkey', 'rsa:3072', '-sha256', '-days', '10950', '-nodes',
      '-keyout', $privada, '-out', $publica, '-subj', '/CN=Plano de Treino')
    Rodar-OpenSsl @('pkcs12', '-export', '-name', 'planotreino', '-inkey', $privada, '-in', $publica,
      '-out', $chave, '-passout', 'env:SENHA_DA_CHAVE')
    [IO.File]::WriteAllText($arquivoSenha, $env:SENHA_DA_CHAVE)
  } finally {
    Remove-Item $privada, $publica -Force -ErrorAction SilentlyContinue
    Remove-Item Env:SENHA_DA_CHAVE -ErrorAction SilentlyContinue
  }
  Write-Host 'Chave criada.'
} else {
  Write-Host 'A chave já existia e foi mantida.'
}

$senha = [IO.File]::ReadAllText($arquivoSenha).Trim()

# A impressão digital do certificado é pública: o build a usa para conferir que assinou com a chave certa.
$certificado = New-Object Security.Cryptography.X509Certificates.X509Certificate2 $chave, $senha
$resumo = [Security.Cryptography.SHA256]::Create().ComputeHash($certificado.RawData)
$digital = -join ($resumo | ForEach-Object { $_.ToString('x2') })
[IO.File]::WriteAllText($ArquivoCertificado, "$digital`n")

if ($Teste) {
  Write-Host "TESTE: nada foi enviado ao GitHub. Impressão digital: $digital"
  exit 0
}

[Convert]::ToBase64String([IO.File]::ReadAllBytes($chave)) | gh secret set ANDROID_CHAVE --repo $repositorio
if ($LASTEXITCODE -ne 0) { Parar 'não consegui guardar a chave no GitHub.' }
$senha | gh secret set ANDROID_SENHA --repo $repositorio
if ($LASTEXITCODE -ne 0) { Parar 'não consegui guardar a senha no GitHub.' }

Write-Host ''
Write-Host 'PRONTO. A chave está nos segredos do GitHub.' -ForegroundColor Green
Write-Host "Faça uma cópia desta pasta num pen drive ou num lugar seguro: $Pasta"
Write-Host 'Sem ela, não dá para atualizar o app. Não mande a ninguém nem ponha no GitHub.'

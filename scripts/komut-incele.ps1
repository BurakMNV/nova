# Windows PowerShell 5.1: ASCII kaynak, UTF-8 boru. Gelen metin hic calistirilmaz.
using namespace System.Management.Automation.Language

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
# -NoProfile oturumunun yerlesik takma adlarini bir kez al. Girdiden
# komut arama/modul yukleme yapma, gelen tanimlari hic uygulama.
$takma = @{}
# Tam yoldan yukle: ilk komutta bilgisayardaki butun moduller taranmasin.
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility"
foreach ($ad in (Get-Alias)) { $takma[$ad.Name] = $ad.Definition }
# Makineye kayitli uygulama adlari. Girdiden yol olusturma, dosya arama
# veya calistirma yok. Kullaniciya ait App Paths kayitlarina guvenme.
$uygulamalar = @{}
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Management"
$kokler = @($env:ProgramFiles, $env:ProgramW6432, ${env:ProgramFiles(x86)})
foreach ($anahtar in (Get-ChildItem -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths' -ErrorAction SilentlyContinue)) {
    $dosya = $anahtar.PSChildName
    if ($dosya -notmatch '^[a-z0-9][a-z0-9_.+-]*\.exe$') { continue }
    try {
        $yol = ([string]$anahtar.GetValue('')).Trim('"')
        foreach ($dizin in $kokler) {
            if ($dizin -and $yol.StartsWith($dizin + '\', [StringComparison]::OrdinalIgnoreCase) -and
                $yol.EndsWith('\' + $dosya, [StringComparison]::OrdinalIgnoreCase) -and !$yol.Contains('..')) {
                $uygulamalar[$dosya] = $uygulamalar[$dosya.Substring(0, $dosya.Length - 4)] = $true
            }
        }
    } catch { continue }
}
while ($null -ne ($satir = [Console]::ReadLine())) {
    $id, $veri = $satir.Split(' ', 2)
    try {
        $metin = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($veri))
        $token = $hata = $null
        $kok = [Parser]::ParseInput($metin, [ref]$token, [ref]$hata)
        $agac = $kok.FindAll({ $true }, $true)
        if ($agac.Count -gt 1024) { throw 'sinir' }

        # FindAll ust dugumu once verir. AST nesnelerini JSON'a dogrudan acma.
        $sira = @{}
        $liste = foreach ($a in $agac) {
            $sira[$a] = $sira.Count
            $tur = $a.GetType().Name
            $deger = $ek = ''
            switch ($tur) {
                CommandAst {
                    $deger = $a.GetCommandName()
                    $ek = $a.InvocationOperator
                    if ($deger -and $takma.ContainsKey($deger)) { $deger = $takma[$deger] }
                }
                CommandParameterAst { $deger = $a.ParameterName }
                StringConstantExpressionAst { $deger = $a.Value; $ek = $a.StringConstantType }
                ExpandableStringExpressionAst { $deger = $a.Value; $ek = $a.StringConstantType }
                ConstantExpressionAst { $deger = $a.Extent.Text }
                VariableExpressionAst { $deger = $a.VariablePath.UserPath; $ek = $a.Splatted }
                TypeExpressionAst { $deger = $a.TypeName.FullName }
                TypeConstraintAst { $deger = $a.TypeName.FullName }
                AssignmentStatementAst { $deger = $a.Operator }
                BinaryExpressionAst { $deger = $a.Operator }
                UnaryExpressionAst { $deger = $a.TokenKind }
                InvokeMemberExpressionAst { $ek = $a.Static }
                MemberExpressionAst { $ek = $a.Static }
            }
            $ust = if ($null -eq $a.Parent) { -1 } else { $sira[$a.Parent] }
            $kayit = @{ p = $ust; t = $tur; v = [string]$deger; k = [string]$ek }
            if ($tur -eq 'StringConstantExpressionAst' -and $uygulamalar.ContainsKey($deger)) { $kayit.u = $true }
            $kayit
        }
        $yanit = @{ id = $id; hatali = ($hata.Count -gt 0 -or $null -ne $kok.ScriptRequirements); liste = @($liste) }
        [Console]::WriteLine((ConvertTo-Json -InputObject $yanit -Depth 4 -Compress))
    } catch {
        [Console]::WriteLine((ConvertTo-Json -InputObject @{ id = $id; hata = $true } -Compress))
    }
}

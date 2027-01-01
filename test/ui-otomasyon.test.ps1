# Yerel WinForms deneyi. Sadece aynı PID'deki benzersiz pencereye UIA gönderir.
param([switch]$Olc, [switch]$Eski)
$ErrorActionPreference = 'Stop'
$ui = Get-Content -Raw -Encoding UTF8 scripts/ui-otomasyon.ps1
$cs = [regex]::Match($ui, "(?s)using System;.*?(?=\r?\n'@)").Value
Add-Type -TypeDefinition $cs -ReferencedAssemblies @('UIAutomationClient','UIAutomationTypes','WindowsBase')
$state = [hashtable]::Synchronized(@{ title = [guid]::NewGuid().ToString(); count = 0 })
$thread = [runspacefactory]::CreateRunspace()
$thread.ApartmentState = 'STA'
$thread.ThreadOptions = 'ReuseThread'
$thread.Open()
$worker = [powershell]::Create()
$worker.Runspace = $thread
[void]$worker.AddScript({
    param($state)
    Add-Type -AssemblyName System.Windows.Forms
    $form = New-Object Windows.Forms.Form
    $form.Text = $state.title
    $form.Width = 420
    $form.Height = 360
    $form.ShowInTaskbar = $false
    $form.MinimizeBox = $false
    $form.StartPosition = 'Manual'
    $form.Left = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Right - $form.Width
    $form.Top = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Bottom - $form.Height
    $box = $form
    $form.SuspendLayout()
    1..15 | ForEach-Object {
        $panel = New-Object Windows.Forms.Panel
        $panel.AccessibleName = "Bölüm $_"
        $panel.Dock = 'Fill'
        $box.Controls.Add($panel)
        $box = $panel
    }
    1..100 | ForEach-Object {
        $label = New-Object Windows.Forms.Label
        $label.Text = "Satır $_"
        $box.Controls.Add($label)
    }
    $top = 25
    foreach ($name in @('Beğenilen Şarkılar','Liste A','Liste B','Deneme','Devam','İleri','Geç','Ürün','Profil','Bekle','Çal Beğenilen Şarkılar')) {
        $button = New-Object Windows.Forms.Button
        $button.Top = $top
        $top += 24
        $button.Width = 230
        $button.Text = $name
        $button.Name = switch ($name) {
            'Devam' { 'btnDelete' }
            'İleri' { 'payment' }
            'Geç' { 'subscribe' }
            'Ürün' { 'send_message' }
            'Profil' { 'closeAccount' }
            'Bekle' { 'x' * 140 + '-sil' }
            default { $name }
        }
        $button.Add_Click({
            $state.count++
            if ($this.Text -eq 'Beğenilen Şarkılar') {
                $label = $box.Controls['Deneme']
                $label.Text = if ($label.Text -eq 'Deneme') { 'İçerik değişti' } else { 'Deneme' }
            }
        })
        $box.Controls.Add($button)
    }
    # Başlık çubuğundaki pencere menüsünün adı Türkçe Windows'ta da "Sistem"dir.
    $sistem = New-Object Windows.Forms.Button
    $sistem.Text = 'Sistem'; $sistem.Top = $top; $sistem.Left = 200
    $sistem.Add_Click({ $state.sistem++ })
    $box.Controls.Add($sistem)
    $inputBox = New-Object Windows.Forms.TextBox
    $inputBox.Top = $top
    $inputBox.AccessibleName = 'Gizli'
    $inputBox.UseSystemPasswordChar = $true
    $box.Controls.Add($inputBox)
    $state.close = [System.Action]{ $form.Close() }
    $form.ResumeLayout()
    $state.clear = [System.Action]{
        $box.SuspendLayout()
        foreach ($label in @($box.Controls)) {
            if ($label -is [Windows.Forms.Label]) { $label.Dispose() }
        }
        $box.ResumeLayout()
    }
    $form.Add_Shown({ $state.form = $form })
    [Windows.Forms.Application]::Run($form)
}).AddArgument($state)
$job = $worker.BeginInvoke()
try {
    for ($i = 0; $i -lt 100 -and !$state.form; $i++) { Start-Sleep -Milliseconds 50 }
    if (!$state.form) { throw 'Form açılamadı' }
    $title = $state.title
    if ($Olc) {
        $state.form.Invoke($state.clear)
        $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
        $env:OLC_PENCERE = $title
        $env:OLC_KIMLIK = "$([int]$state.form.Handle):$PID"
        $env:OLC_ESKI = [string]$Eski.IsPresent
        @'
import { BilgisayarUi, uiPencere } from './src/server/bilgisayar-ui.ts';
const pencere = process.env.OLC_PENCERE;
const pencereKimligi = process.env.OLC_KIMLIK;
const eski = process.env.OLC_ESKI === 'True';
const ui = new BilgisayarUi(eski ? { betikYolu: 'scripts/ui-otomasyon.ps1' } : {});
const hedef = 'Beğenilen Şarkılar';
const olc = async (istek) => {
  const t = performance.now();
  const r = await uiPencere.run({ pencereKimligi }, () => ui.calistir(istek));
  const ms = performance.now() - t;
  if (!r.ok || (istek.eylem === 'pencereler' && !r.pencereler.some(p => p.baslik === pencere))
    || (istek.eylem === 'incele' && (r.pencere.baslik !== pencere || !r.ogeler.some(o => o.ad === hedef)))
    || (istek.eylem === 'tikla' && (!r.degisti || r.yontem !== 'invoke'))) {
    console.error(istek.eylem, r.ok, r.toplam, r.kesildi, r.pencere?.baslik === pencere, hedef,
      r.pencere?.baslik === pencere && r.ogeler?.slice(0, 12).map(o => o.ad));
    throw Error(istek.eylem);
  }
  return Math.round(ms);
};
console.log({ eski, ilk: await olc({ eylem: 'pencereler' }) });
for (const istek of [{ eylem: 'incele', pencere }, { eylem: 'tikla', pencere, hedef }, { eylem: 'pencereler' }]) {
  const ms = [];
  for (let i = 0; i < 10; i++) ms.push(await olc(istek));
  ms.sort((a, b) => a-b);
  console.log(istek.eylem, ms.join(','), 'median', (ms[4]+ms[5])/2, 'max', ms[9]);
}
'@ | node --import tsx --input-type=module
        if ($LASTEXITCODE -ne 0 -or $state.count -ne 10) { throw "Ölçüm başarısız count=$($state.count)" }
        return
    }
    # Kimlik verilince ad ne olursa olsun yalnız o pencere bulunur; olmayan kimlik başka pencereye düşmez.
    [Orkestra.UiOtomasyon]::IstenenKimlik = '12345:1'
    if ([Orkestra.UiOtomasyon]::Denetle('incele', $title, '', '', $false).kod -ne 'pencere_bulunamadi') { throw 'Olmayan kimlik başka pencereye düştü' }
    [Orkestra.UiOtomasyon]::Temizle()
    $check = [Orkestra.UiOtomasyon]::Denetle('incele', $title, '', '', $false)
    if ($check) { throw $check.kod }
    $view = [Orkestra.UiOtomasyon]::Incele($title)
    "visited=$($view.ziyaret) total=$($view.toplam)"
    if ($view.pencere.pid -ne $PID -or $view.pencere.baslik -ne $title) { throw 'Yanlış pencere' }
    if ($view.ogeler.ad -notcontains 'Beğenilen Şarkılar') { throw "Derindeki menü yok. Öğe sayısı $($view.ogeler.Count)" }
    if (!$view.kesildi -or $view.ogeler.Count -ne 120) { throw 'Görünüm sınırı hatalı' }
    $id = "$([int]$state.form.Handle):$PID"
    if ([Orkestra.UiOtomasyon]::PencereDogrula($id, '', $title)) { throw 'Deneme penceresi doğrulanamadı' }
    if ([Orkestra.UiOtomasyon]::PencereDogrula("1:$PID", '', $title) -ne 'pencere_degisti') { throw 'Yanlış HWND' }
    if ([Orkestra.UiOtomasyon]::PencereDogrula($id, '', 'Başka') -ne 'pencere_degisti') { throw 'Başlık değişti' }
    if ($view.ogeler.ad -contains 'Satır 100') { throw 'Testte hedef ilk 120 dışında olmalı' }
    $target = [Orkestra.UiOtomasyon]::Incele($title, 'Satır 100')
    if ($target.ogeler[0].ad -ne 'Satır 100') { throw 'Hedef kayboldu' }
    $state.form.Invoke($state.clear)
    $choices = [Orkestra.UiOtomasyon]::Tikla($title, 'Liste')
    $menu = [Orkestra.UiOtomasyon]::Tikla($title, 'Sistem')
    if ($menu.adaylar -or !$menu.ok) { throw "Pencere menüsü seçenek sayıldı: $($menu.kod) $($menu.adaylar.Count)" }
    if ($choices.adaylar.Count -ne 2) { throw "İki aday gerekli $($choices.kod) $($choices.adaylar.Count)" }
    foreach ($name in 'Devam','İleri','Geç','Ürün','Profil','Bekle') {
        if (![Orkestra.UiOtomasyon]::Tikla($title, $name).onayGerekli) { throw "Eksik onay $name" }
    }
    if ([Orkestra.UiOtomasyon]::Tikla($title, 'Gizli').kod -ne 'parola_reddedildi') { throw 'Parola alanına tıklandı' }
    if ([Orkestra.UiOtomasyon]::Yaz($title, 'Gizli', 'test').kod -ne 'parola_reddedildi') { throw 'Parola alanına yazıldı' }
    if ($state.count) { throw 'Yasak düğmeye basıldı' }
    $noop = [Orkestra.UiOtomasyon]::Tikla($title, 'Deneme')
    if (!$noop.ok -or $noop.degisti -ne $false) { throw 'Etkisiz tıklama' }
    $r = [Orkestra.UiOtomasyon]::Tikla($title, 'Şarkıları beğenilenler')
    if (!$r.degisti -or $r.yontem -ne 'invoke' -or $state.count -ne 2) { throw "Invoke başarısız $($r.kod)" }
    "OK total=$($view.toplam) shown=$($view.ogeler.Count) invoke=$($state.count) changed=$($r.degisti) noop=$($noop.degisti)"
} finally {
    if ($state.form) { [void]$state.form.BeginInvoke($state.close) }
    if (!$job.AsyncWaitHandle.WaitOne(2000)) { $worker.Stop() }
    $worker.Dispose()
    $thread.Dispose()
}

// Yalnızca kullanıcının işaretlediği adımlar bu tarayıcıda kalır.
const ad = 'Nova';
const adimlar = [
  ['Yerleşim', 'Sol ve sağ paneli, ayarları, kartları ve komut kutusunu tutamaçtan taşı. Yenileyince yerleri korunmalı. Ayarlardaki Yerleşimi sıfırla ile geri dön.'],
  ['Yerel ses', `Panel açıkken tek nefeste “Hey ${ad} saat kaç” de. Saat kartı bekle. Ardından “Hey ${ad} sabah özetim” de. Görev grafiği görünmeli.`],
  ['Kapalı pencere', `Windows uygulamasında Ayarlar → Hey ${ad} → Dinlemeyi aç ve tepsiye al. Tepsi simgesi hazır olunca “Hey ${ad}” de. Pencere açılınca konuş. Ctrl+Q ile tamamen çıkınca dinleme durmalı.`],
  ['Canlı konuşma', 'Konuş düğmesine basıp “İzmir’de hava nasıl?” de. Konuşma ışığını ve cevap kartını kontrol et. Canlı konuşma için sağlayıcı bağlantısı gerekir.'],
  ['Kimlik ve hafıza', 'Gizli kodunu yalnız kartta gir. Anahtar kuruluysa “Unutma, deneme rengim kehribar” de. Yeni görüşmede rengini sor. Gerçek sırlarla test etme.'],
  ['Hatırlatma', '“Bir dakika sonra bana mola vermeyi hatırlat” de. Panel açıkken bildirim gelmeli. Onu kapat.'],
  ['Taslaklar', '“Spotify’da bir caz listesi ara” de. Rehber kayıtlıysa bir WhatsApp taslağı iste. Bağlantıyı denetle, mesaj gönderme.'],
  ['Bağlantı işi', 'Proje seçmeden “Instagram son videoma minimum bütçeli etkileşim reklamı çık” yaz. İş, Meta bağlantısı hangi ajandaysa ona gider; bağlantı yoksa hiçbir model başlamaz. Harcama ve yayın onay ister.'],
  ['Görev ve karar', 'Deneme projesinde Plan modunda kısa bir inceleme iste. Karttan doğru sohbeti aç. Karar gelirse incele ve vazgeç. Gerçek model kota kullanabilir.'],
  ['Grafikler', 'İşler → Görev analizi ile sayıları karşılaştır. Görev merkezi → Şimdi özetle ile günlükte yeni kaydı gör.'],
  ['Görsel kart', 'Sesle “Örnek verilerim A 12, B 24. Bu iki sayıyı grafikle göster” de. İkinci çubuk birincinin iki katı olmalı.'],
  ['Yerel yedek · isteğe bağlı', 'Ollama ve gerekli modeller kuruluysa internetsiz soruyu ve hassas bilgi içermeyen bir ekranı okumayı dene. Kurulu değilse bu adımı boş bırak.'],
];

export function denemeKur($,demo) {
  const pencere=$('deneme'), liste=$('deneme-adimlar'), bilgi=$('deneme-bilgi');
  const anahtar='alice-deneme-27'+(demo?'-demo':'');
  let secimler=[];
  try{
    const eski=JSON.parse(localStorage.getItem(anahtar));
    if(Array.isArray(eski))secimler=eski;
  }catch{}
  function guncelle(kaydet){
    const isaretler=[...liste.querySelectorAll('input')].map(e=>e.checked);
    bilgi.textContent=isaretler.filter(Boolean).length+' / '+adimlar.length+' işaretlendi'+(demo?' · Demo':' · Bu cihaz');
    if(kaydet)try{localStorage.setItem(anahtar,JSON.stringify(isaretler));}
    catch{bilgi.textContent+=' · Kaydedilemedi';}
  }
  for(const [i,[ad,aciklama]] of adimlar.entries()){
    const satir=document.createElement('label'), onay=document.createElement('input');
    const baslik=document.createElement('strong'),metin=document.createElement('span');
    onay.type='checkbox';
    onay.checked=secimler[i]===true;
    baslik.textContent=(i+1)+'. '+ad;
    metin.append(baslik,document.createTextNode(aciklama));
    satir.append(onay,metin);
    liste.append(satir);
  }
  liste.onchange=()=>guncelle(true);
  guncelle(false);
  $('deneme-ac').onclick=()=>{
    pencere.showModal();
    globalThis.__novaAcilis?.origin?.(pencere, $('deneme-ac'));
    globalThis.__novaAcilis?.basamak?.(pencere, '#deneme-adimlar > label');
    const sirada=liste.querySelector('input:not(:checked)');
    if(sirada)sirada.closest('label').scrollIntoView({block:'center'});
  };
  $('deneme-kapat').onclick=()=>pencere.close();
}

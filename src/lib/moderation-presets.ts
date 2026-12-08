/**
 * İlan moderasyonunda kullanılan hazır mesajlar.
 * Yeni bir kural çıktığında buraya bir satır eklemek yeterli; ekranlar otomatik günceller.
 * Metinler doğrudan ilan sahibine bildirim olarak gider: kibar ve net yazın.
 */

export interface PresetGroup {
  title: string;
  items: string[];
}

/** Reddetme, yayından çekme ve kaldırma nedenleri */
export const REJECT_PRESET_GROUPS: PresetGroup[] = [
  {
    title: "Henüz kabul edilmeyen / yasak ürünler",
    items: [
      "Motorlu taşıt (otomobil, motosiklet, ATV vb.) ilanları henüz onaylanmamaktadır.",
      "Emlak (ev, arsa, dükkan) ve kiralama ilanları şu an kabul edilmemektedir.",
      "Canlı hayvan ilanlarına platformumuzda izin verilmemektedir.",
      "Silah, bıçak, av malzemesi ve benzeri ürünlerin takası yasaktır.",
      "İlaç, gıda takviyesi, tütün, alkol ve benzeri ürünlerin takası yasaktır.",
      "Replika, sahte veya taklit ürünlerin takası yasaktır.",
      "Hediye kartı, kupon, oyun hesabı, abonelik ve dijital kod takası kabul edilmemektedir.",
      "Hizmet, iş ilanı veya ders teklifleri ürün takası kapsamında değildir.",
      "Kişisel bakım ürünlerinin açılmış veya kullanılmış olanları kabul edilmemektedir.",
    ],
  },
  {
    title: "Tekrar ve yanıltıcı ilan",
    items: [
      "Aynı ürün için zaten yayında veya onay bekleyen bir ilanınız var. Lütfen mevcut ilanınızı kullanın.",
      "Fotoğraflar internetten alınmış görünüyor. Ürünün kendi fotoğraflarıyla yeniden ilan verebilirsiniz.",
      "İlan yanıltıcı veya gerçeği yansıtmayan bilgiler içeriyor.",
      "Başlık, açıklama ve fotoğraflar birbiriyle uyuşmuyor.",
    ],
  },
  {
    title: "Kural ihlali",
    items: [
      "Nakit para veya satış talebi içeren ilanlar kabul edilmemektedir; Takasla yalnızca takas içindir.",
      "İlanda telefon numarası, sosyal medya hesabı veya dış bağlantı paylaşılmış. İletişim uygulama içi mesajlaşmayla yapılmalıdır.",
      "Uygunsuz, müstehcen veya saldırgan içerik.",
      "Başkasına ait ürün veya fotoğraf kullanılmış.",
    ],
  },
];

/** Düzenleme (revizyon) isteği notları */
export const REVISION_PRESET_GROUPS: PresetGroup[] = [
  {
    title: "Fotoğraflar",
    items: [
      "İlk (kapak) fotoğraf ürünün kendi gerçek fotoğrafı olmalı; internetten alınmış veya katalog görseli kullanmayın.",
      "Fotoğraflar bulanık veya karanlık. Lütfen ürünü iyi ışıkta, net şekilde tekrar çekin.",
      "Ürünün farklı açılardan çekilmiş en az 2-3 fotoğrafını ekleyin.",
      "Ekran görüntüsü yerine ürünün kendisinin fotoğrafını yükleyin.",
      "Fotoğraflarda ürün dışında kişi, yazı veya alakasız görüntüler var. Lütfen yalnızca ürünü gösterin.",
      "Varsa kusur, çizik veya hasarın yakın çekim fotoğrafını ekleyin.",
      "Fotoğraflar yan veya ters duruyor. Lütfen düz şekilde yükleyin.",
    ],
  },
  {
    title: "Başlık ve açıklama",
    items: [
      "Başlık ürünü tam anlatmıyor. Marka, model ve ürün adını içeren net bir başlık yazın.",
      "Başlıkta gereksiz büyük harf, emoji veya sembol var. Lütfen sade bir başlık yazın.",
      "Başlığı ve açıklamayı ürünle uyumlu ve anlaşılır şekilde yeniden düzenleyin.",
      "Açıklamaya ürünün kullanım durumunu, varsa kusurlarını ve kutu/aksesuar bilgisini ekleyin.",
      "Açıklama çok kısa. Ürünün özelliklerini (marka, model, beden, ölçü, kapasite vb.) yazın.",
    ],
  },
  {
    title: "Kategori ve diğer bilgiler",
    items: [
      "Ürün yanlış kategoride. Lütfen doğru kategoriyi seçin.",
      "Seçilen ürün durumu (sıfır, az kullanılmış vb.) fotoğraflarla uyuşmuyor. Lütfen düzeltin.",
      "İstediğiniz takas seçeneklerini daha net ve anlaşılır yazın.",
      "Her ürün için ayrı ilan verin; birden fazla ürünü tek ilanda toplamayın.",
      "İlanda fiyat veya nakit talebi var. Takasla yalnızca takas içindir; lütfen fiyat bilgisini kaldırın.",
      "İlanda telefon numarası, sosyal medya veya bağlantı var. Lütfen kaldırın; iletişim uygulama içi mesajlaşmayla yapılır.",
      "Konum bilgisi hatalı görünüyor. Lütfen doğru il ve ilçeyi seçin.",
    ],
  },
];

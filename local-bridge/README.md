# Şişe Takip — Yerel Ağ Python Köprüsü & Mobil PWA

Bu klasör, bilgisayarda açık olan **Şişe Takip** (Vercel üzerindeki canlı site veya yerel sunucu) ile aynı Wi-Fi ağındaki telefon arasında arka uç sunucusu olmadan anlık veri senkronizasyonu sağlayan **Python Köprü Sunucusunu** ve **Mobil PWA Uygulamasını** içerir.

## Nasıl Çalışır?

1. Python köprüsü bilgisayarınızda sıfır ek kurulumla (`8765` portu) çalışır.
2. Telefonunuzdaki tarayıcı bu köprü üzerinden **Şişe Takip Mobil** arayüzünü açar.
3. Telefondan yaptığınız `+1`, `-1` ve `Yeni Marka` eklemeleri anında PC'deki açık **Şişe Takip** sayfasına aktarılır ve `localStorage` verinize işlenir.
4. Bilgisayardan yaptığınız teslimat (200 şişe), düzenleme veya silme işlemleri de aynı anda telefon ekranına yansır.

---

## Kurulum ve Başlatma

### 1. Köprüyü Başlatın
`local-bridge\baslat.bat` dosyasına çift tıklayın veya terminalde çalıştırın:

```powershell
python local-bridge/bridge.py
```

İsteğe bağlı farklı port için: `python local-bridge/bridge.py --port 8765`

> **Windows Güvenlik Duvarı:** İlk çalıştırmada güvenlik duvarı uyarısı çıkarsa **"Özel ağlar"** seçeneğine izin verin (telefonun bilgisayara erişebilmesi için gereklidir).

### 2. PC Tarayıcısında Bağlayın
Bilgisayarınızda Vercel üzerindeki **Şişe Takip** uygulamasını açın. Üstteki **"Mobil Bağlantı"** butonuna tıklayın:
- Chrome/Edge ilk bağlantıda *"Yerel ağınızdaki cihazları bulma ve bunlara bağlanma"* izni isterse **İzin Ver**'e basın.
- Bağlantı sağlandığında ekranda **QR kod** ve yerel ağ adresi (`http://192.168.x.x:8765`) görünecektir.

### 3. Telefondan Açın ve Ana Ekrana Ekleyin (Uygulama Gibi)
Telefonunuz bilgisayar ile aynı Wi-Fi ağında olmalıdır. QR kodu okutun (veya adresi tarayıcıya yazın).

- **Android (Chrome):** Sağ üst menü (`⋮`) → **Ana ekrana ekle / Uygulamayı yükle**
- **iPhone / iPad (Safari):** Paylaş butonu (`↑`) → **Ana Ekrana Ekle**

Bundan sonra telefonunuzda doğrudan uygulama simgesinden tam ekran açabilirsiniz.

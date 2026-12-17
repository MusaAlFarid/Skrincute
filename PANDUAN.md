# Cara memakai Skrincute

[English version](README.md)

Skrincute memotret satu halaman web penuh, lalu menyusun screenshot dan rincian animasinya di Figma sebagai layer yang bisa diedit.

Ada dua bagian yang dipakai bersama:

- **Ekstensi Chrome** memotret halaman dan menghasilkan satu file `.skrincute`.
- **Plugin Figma** membuka file itu di kanvas.

## 1. Unduh

1. Di halaman GitHub ini, klik **Code → Download ZIP**.
2. Ekstrak ZIP ke folder yang tidak akan Anda hapus atau pindahkan. Chrome dan Figma memuat Skrincute langsung dari folder itu.

## 2. Pasang (cukup sekali)

**Di Chrome**

1. Buka `chrome://extensions`.
2. Nyalakan **Developer mode** di kanan atas.
3. Klik **Load unpacked**, lalu pilih folder `extension` di dalam hasil ekstrak.
4. Klik ikon puzzle di kanan atas Chrome, lalu sematkan Skrincute supaya ikonnya selalu terlihat.

**Di Figma** (harus aplikasi desktop)

1. Buka sebuah file desain.
2. Buka menu Figma → **Plugins → Development → Import plugin from manifest…**
3. Pilih `manifest.json` di dalam folder `plugin`.

## 3. Potret halaman

1. Buka halaman web yang ingin dipotret di Chrome.
2. Klik ikon Skrincute. Panel terbuka di samping halaman.
3. Atur pilihannya:

   | Pilihan | Artinya |
   |---|---|
   | **Viewport** | Lebar halaman: Desktop 1440, Laptop 1280, atau Mobile 390. |
   | **Resolution** | 1× untuk ukuran biasa, 2× untuk gambar yang lebih tajam. |
   | **Responsive** | Membuat tiga versi sekaligus: desktop, tablet, dan mobile. |
   | **Animation breakdown** | Merekam rincian animasi. Matikan kalau hanya perlu screenshot. |

4. Klik **Capture this page**. Tetap di tab itu sampai selesai.
5. File `.skrincute` tersimpan di folder Downloads.

![Panel Skrincute saat memilih ukuran](store/screenshot-1-choose.png)

## 4. Buka di Figma

1. Jalankan plugin: menu Figma → **Plugins → Development → Skrincute**.
2. Tarik file `.skrincute` ke panel plugin, atau klik **Open a capture file**.
3. Screenshot dan kartu animasinya muncul di kanvas.

Status **Server** di panel boleh diabaikan. Server tidak diperlukan kalau Anda memakai ekstensi.

## Yang perlu diketahui

- Halaman dimuat ulang sebelum dan sesudah dipotret. Simpan dulu isian yang belum dikirim.
- Chrome menampilkan pemberitahuan bahwa Skrincute sedang men-debug browser. Itu normal dan hilang setelah selesai.
- Kalau Anda sedang login, hasilnya berisi apa yang Anda lihat di halaman itu. Periksa filenya sebelum dibagikan.
- Angka bertanda ≈ adalah perkiraan. Nama animasi juga ditebak otomatis, jadi periksa lagi.
- Efek hover dan sebagian besar efek klik belum direkam.
- Halaman `chrome://` dan Chrome Web Store tidak bisa dipotret.

## Kalau ada masalah

| Masalah | Coba ini |
|---|---|
| Proses sangat lambat | Pastikan tab yang dipotret tetap terlihat. Situs berat bisa butuh beberapa menit. |
| Hanya perlu screenshot | Matikan **Animation breakdown** supaya lebih cepat. |
| Ekstensi tidak bereaksi | Buka `chrome://extensions`, klik ikon muat ulang di kartu Skrincute, lalu coba lagi. |
| Ekstensi atau plugin hilang | Folder hasil ekstrak mungkin terhapus atau pindah. Unduh dan pasang ulang. |

## Memperbarui

Unduh ZIP terbaru, ganti isi folder lama, lalu klik ikon muat ulang di `chrome://extensions`. Di Figma, tutup lalu jalankan lagi pluginnya.

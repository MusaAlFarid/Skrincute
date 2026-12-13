# Skrincute

Plugin Figma untuk memotret halaman web secara penuh, lengkap dengan breakdown animasinya. Hasilnya langsung jadi layer di Figma.

## Pakai di komputer sendiri

1. Pasang [Node.js](https://nodejs.org) 20 atau lebih baru.
2. Klik dua kali `jalankan-server.bat`. Pertama kali akan mengunduh Chromium, jadi agak lama. Biarkan jendelanya terbuka.
3. Buka Figma **desktop** → menu Plugins → Development → **Import plugin from manifest…** → pilih `plugin/manifest.json`.
4. Jalankan plugin GerakShot, tempel alamat halaman, klik **Potret**.

## Isi hasil

- Nama tiap section di kiri screenshot (dari judul atau kelas elemennya).
- Screenshot dengan penanda bernomor.
- Breakdown animasi, dikelompokkan per section. Tiap kartu punya nama (Fade up, Text reveal, Scroll stack card, Horizontal scroll, Tab switch, Marquee, dan lain-lain), frame, pemicu, durasi, delay, easing, dan properti yang berubah.
- Tab, slider, dan efek scroll ditampilkan berjejer horizontal, satu gambar per keadaan.
- Animasi CSS dibaca persis. Animasi JavaScript diberi tanda ≈ karena angkanya perkiraan.

Nama animasi dan section ditebak secara otomatis, jadi cek lagi dan ubah teksnya kalau perlu.

## Batasan

- Halaman yang butuh login tidak bisa dipotret (server membuka halaman sebagai pengunjung baru).
- Sebagian situs menolak browser otomatis.
- Animasi hover belum direkam. Klik hanya untuk tab dan slider yang umum (ARIA tab, Webflow, Swiper). Canvas, WebGL, dan video hanya tampil sebagai gambar.
- Tinggi halaman maksimum 20.000 px. Maksimal 40 jenis animasi.
- Alamat jaringan internal (localhost, 192.168.x.x, dll.) sengaja diblokir.

## Nanti: online

`server/Dockerfile` siap dipakai di hosting container. Wajib isi variabel `API_KEY`, lalu isi alamat dan kunci yang sama di plugin. Pasang di belakang HTTPS.

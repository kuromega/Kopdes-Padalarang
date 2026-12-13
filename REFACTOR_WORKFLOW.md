# Panduan Langkah demi Langkah Merapikan Aplikasi

Panduan ini menjelaskan cara merapikan aplikasi koperasi dengan risiko sekecil mungkin. Anda tidak perlu mengubah kode sendiri. Jika menggunakan bantuan AI/pengembang, berikan langkah yang sesuai satu per satu dan minta mereka menunjukkan hasilnya sebelum lanjut.

## Sebelum mulai: amankan data

1. Buka aplikasi dan masuk sebagai Pengurus.
2. Buka menu **Backup & Cloud**, lalu klik **Unduh Backup (.JSON)**.
3. Simpan file backup di tempat aman. Jangan kirim file ini ke orang lain karena bisa berisi data anggota.
4. Simpan salinan kode aplikasi saat ini. Jika aplikasi ada di GitHub, pastikan perubahan nanti dibuat sebagai perubahan baru sehingga versi lama masih bisa dipulihkan.
5. Jangan mencoba proses ini pada aplikasi yang sedang dipakai untuk transaksi sungguhan. Gunakan salinan/uji coba terlebih dahulu.

**Berhenti dan minta bantuan** jika backup gagal, file backup tidak ditemukan, atau Anda tidak yakin cara memulihkan data.

## Langkah pengerjaan

### Langkah 1 — Periksa kondisi awal

Minta pengembang menjalankan aplikasi yang sekarang dan mencatat apakah hal-hal ini bekerja:

- Login dan logout untuk setiap peran.
- Menambah produk, mengubah stok, melakukan transaksi, dan retur.
- Melihat data anggota, simpanan, pinjaman, serta SHU.
- Membuka aplikasi di dua perangkat dan melihat apakah perubahan tersinkron.

Catatan ini menjadi pembanding setelah aplikasi dirapikan.

### Langkah 2 — Rapikan susunan file saja

Minta pengembang memisahkan tampilan, gaya, dan fungsi program ke file yang lebih teratur. Pada tahap ini, jangan mengubah cara kerja aplikasi atau desainnya.

Setelah selesai, cek ulang alur pada Langkah 1. Jika ada yang rusak, hentikan dan minta diperbaiki sebelum lanjut.

### Langkah 3 — Perbaiki sinkronisasi antarperangkat

Minta pengembang memastikan perubahan di satu perangkat muncul di perangkat lain, dan aplikasi memberi tahu jika cloud gagal dihubungi.

Uji dengan dua perangkat:

1. Buka aplikasi di kedua perangkat.
2. Ubah satu data uji di perangkat pertama.
3. Tunggu beberapa detik dan pastikan perubahan muncul di perangkat kedua.
4. Putuskan internet sebentar, lakukan perubahan uji, lalu sambungkan kembali.
5. Pastikan status koneksi memberi tahu apakah data sudah tersinkron.

Jangan gunakan data transaksi asli untuk pengujian.

### Langkah 4 — Periksa keamanan akun dan data

Minta pengembang memeriksa aturan akses Supabase agar setiap peran hanya dapat melakukan hal yang sesuai. Pastikan kata sandi atau kunci rahasia server tidak ditaruh di file yang dikirim ke browser.

Jangan mengubah pengaturan Supabase sendiri jika belum terbiasa. Pengaturan yang keliru dapat membuat aplikasi gagal login atau membuka data kepada pihak yang tidak semestinya.

### Langkah 5 — Uji alur penting

Minta pengembang menguji login, pendaftaran, transaksi, retur, perubahan stok, pembayaran cicilan, pencairan SHU, backup, dan penggunaan saat internet terputus.

Bandingkan hasilnya dengan catatan Langkah 1. Pastikan stok dan jumlah transaksi tetap benar setelah transaksi maupun retur.

### Langkah 6 — Coba dulu, baru gunakan

1. Minta pengembang menyiapkan versi uji coba.
2. Coba semua alur penting dengan data contoh.
3. Jika hasilnya benar, buat backup terbaru.
4. Baru terapkan versi baru ke penggunaan sebenarnya.
5. Simpan versi lama dan backup sampai versi baru terbukti stabil.

Jika ditemukan masalah, hentikan penggunaan versi baru untuk transaksi. Pulihkan versi aplikasi dan data dari backup dengan bantuan pengembang.

## Kalimat yang bisa langsung dikirim ke pengembang

> Tolong kerjakan refactor bertahap sesuai panduan ini. Jangan mengubah fitur atau desain saat memisahkan file. Uji setiap tahap dengan data contoh, tunjukkan hasilnya, dan jangan terapkan ke penggunaan sebenarnya sebelum saya menyetujui hasil uji. Jangan bagikan file backup atau data anggota.

## Kapan pekerjaan dianggap selesai?

- Fitur yang sebelumnya bekerja tetap bekerja.
- Perubahan data tersinkron antarperangkat dan status kegagalan terlihat jelas.
- Akun dan data dibatasi sesuai peran.
- Transaksi, stok, dan retur memberikan hasil yang benar.
- Backup dapat dibuat dan tersedia untuk pemulihan.
- Versi baru sudah diuji dengan data contoh sebelum dipakai sungguhan.

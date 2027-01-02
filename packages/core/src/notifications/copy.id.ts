import type { CopyStrings } from './copy';

export const id: CopyStrings = {
  money: {
    owedToYou: 'Kamu akan menerima {amount}',
    youOwe: 'Kamu berutang {amount}',
    settled: 'Semua lunas',
    netPositive: 'Total kamu akan menerima {amount}',
    netNegative: 'Saldomu {amount}',
  },
  partialOf: '{amount} dari {owed}',
  notificationFallbacks: {
    description: 'Sebuah pengeluaran',
    group: 'grupmu',
  },
  notifications: {
    expense_added: {
      title: '{actor} menambahkan pengeluaran',
      body: '{description} · {amount} di {group}',
    },
    expense_edited: {
      title: '{actor} mengedit pengeluaran',
      body: '{description} di {group}',
    },
    expense_deleted: {
      title: '{actor} menghapus pengeluaran',
      body: '{description} di {group}',
    },
    you_owe: {
      title: 'Kamu berutang {amount}',
      body: '{description} di {group}',
    },
    settlement_initiated: {
      title: '{actor} membayarmu {amount}',
      body: 'Ketuk untuk konfirmasi kamu sudah menerimanya',
    },
    settlement_confirm_request: {
      title: '{actor} bilang sudah membayarmu {amountOf}',
      body: 'Konfirmasi agar saldomu tetap benar',
    },
    settlement_confirmed: {
      title: 'Lunas dengan {actor}',
      body: '{amount} di {group}',
    },
    settlement_cancelled: {
      title: '{actor} menarik pembayaran',
      body: '{amount} di {group} jadi utang lagi',
    },
    settlement_disputed: {
      title: '{actor} belum menerimanya',
      body: '{amount} di {group} — cek dengannya',
    },
    nudge: {
      title: 'Pengingat santai dari {actor}',
      body: '{amount} tertunda di {group}',
    },
    ghost_claimed: {
      title: '{actor} bergabung ke {group}',
      body: 'Pengeluaran lamanya sekarang terhubung',
    },
    group_invite_accepted: {
      title: '{actor} bergabung ke {group}',
      body: 'Sapa, yuk',
    },
    digest_daily: {
      title: 'Hari ini di {group}',
      body: '{count} kabar · saldomu {amount}',
    },
    trip_nudge_morning: {
      title: 'Ada pengeluaran kemarin?',
      body: 'Catat pengeluaranmu di {group} selagi masih ingat',
    },
    trip_nudge_evening: {
      title: 'Sebelum lupa',
      body: 'Hari ini kamu bayar apa di {group}?',
    },
    expense_disputed: {
      title: '{actor} merasa ada yang keliru',
      body: '{description} di {group} — coba cek',
    },
    expense_dispute_resolved: {
      title: 'Koreksimu sudah dijawab',
      body: '{description} di {group}',
    },
    ghost_claim_requested: {
      title: 'Ada yang ingin gabung ke {group}',
      body: 'Dia mengaku sebagai {name}. Tidak ada yang berubah sampai kamu konfirmasi.',
    },
    ghost_claim_approved: {
      title: 'Kamu masuk {group}',
      body: 'Semua yang tercatat atas nama {name} jadi milikmu',
    },
    ghost_claim_declined: {
      title: 'Tidak dikonfirmasi',
      body: '{group} tidak mengonfirmasi tempat itu. Kamu tetap bisa bergabung sebagai dirimu sendiri.',
    },
    member_link_requested: {
      title: '{actor} bilang kamu adalah {name} di {group}',
      body: 'Terima untuk mengambil tempat itu beserta catatannya. Bukan kamu? Bilang saja.',
    },
    member_link_accepted: {
      title: '{actor} mengonfirmasi dirinya {name}',
      body: 'Semua yang tercatat atas nama itu di {group} kini miliknya.',
    },
    member_link_declined: {
      title: '{actor} bilang dirinya bukan {name}',
      body: '{name} di {group} tetap seperti semula.',
    },
    member_linked: {
      title: 'Semua atas nama {name} kini milikmu',
      body: 'Admin {group} bilang itu kamu.',
    },
    group_added: {
      title: '{actor} menambahkanmu ke {group}',
      body: 'Ketuk untuk membuka grup',
    },
    group_invite: {
      title: '{actor} ingin menambahkanmu ke {group}',
      body: 'Ketuk untuk gabung atau tolak',
    },
    member_removed: {
      title: 'Kamu dikeluarkan dari {group}',
      body: 'Pengeluaran lamamu tetap di riwayat grup',
    },
    new_device_login: {
      title: 'Masuk baru di {device}',
      body: 'Jika ini bukan kamu, keluarkan perangkat itu dan ubah cara masukmu.',
    },
    digest_weekly: {
      title: 'Minggumu di Waves',
      body: '{count} pengeluaran · {amount}',
    },
    resplit: {
      title: '{actor} memindahkan bagian pengeluaranmu',
      body: '{actor} memindahkan bagianmu dari {count} pengeluaran di {group} ke anggota lain. Saldomu di sana sekarang {amount}.',
    },
    rent_recorded: {
      title: '{actor} mencatat sewa diterima',
      body: '{group}',
    },
    family_reminder: {
      title: 'Ada pengingat baru untukmu',
      body: 'Ada pengingat baru untukmu',
    },
    group_import: {
      title: '{actor} mengimpor pengeluaran',
      body: '{count} pengeluaran ditambahkan ke {group}',
    },
    company_leave_requested: {
      title: '{name} mengajukan cuti',
      body: 'Ketuk untuk meninjau di {group}',
    },
    company_leave_approved: {
      title: 'Cutimu disetujui',
      body: '{group}',
    },
    company_leave_rejected: {
      title: 'Cutimu ditolak',
      body: '{group}',
    },
    company_claim_submitted: {
      title: '{name} mengajukan pengeluaran',
      body: '{amount} · {description}',
    },
    company_claim_approved: {
      title: 'Pengeluaranmu disetujui',
      body: '{amount} · {description}',
    },
    company_claim_rejected: {
      title: 'Pengeluaranmu ditolak',
      body: '{amount} · {description}',
    },
    company_claim_reimbursed: {
      title: 'Kamu mendapat penggantian {amount}',
      body: 'Dibayar kembali di {group}',
    },
    company_payment: {
      title: 'Ada pembayaran tercatat untukmu',
      body: '{amount} · {group}',
    },
    company_payment_undone: {
      title: 'Pembayaran untukmu dibatalkan',
      body: '{description}',
    },
    company_task_assigned: {
      title: 'Kamu mendapat tugas',
      body: '{description}',
    },
    company_task_done: {
      title: 'Sebuah tugas selesai',
      body: '{description}',
    },
    company_task_blocked: {
      title: 'Ada tugas terhambat',
      body: '{description}',
    },
    company_event: {
      title: 'Kalender: {description}',
      body: 'Kamu diikutsertakan · {group}',
    },
    company_estimate_accepted: {
      title: 'Penawaran diterima',
      body: '{description} · {amount}',
    },
    company_estimate_declined: {
      title: 'Penawaran ditolak',
      body: '{description} · {amount}',
    },
    company_bill_paid: {
      title: 'Sebuah tagihan lunas',
      body: '{description} · {amount}',
    },
    company_ticket_assigned: {
      title: 'Ada keluhan yang diberikan kepadamu',
      body: '{description}',
    },
    company_ticket_resolved: {
      title: 'Keluhanmu sudah diselesaikan',
      body: '{description}',
    },
    company_vendor_payment: {
      title: 'Ada pembayaran tercatat untukmu',
      body: '{amount} · {group}',
    },
    company_vendor_order: {
      title: 'Ada pesanan baru untukmu',
      body: '{group}',
    },
    company_vendor_bill_submitted: {
      title: '{name} mengirim tagihan',
      body: '{amount} · menunggu konfirmasimu',
    },
    company_vendor_bill_confirmed: {
      title: 'Tagihanmu dikonfirmasi',
      body: '{amount} · {group}',
    },
    company_vendor_bill_rejected: {
      title: 'Tagihanmu ditolak',
      body: '{amount} · {note}',
    },
    company_vendor_bill_reply: {
      title: '{name} membalas soal tagihan yang ditolak',
      body: '{note}',
    },
    company_vendor_bill_remind: {
      title: '{name} menanyakan tagihan',
      body: '{amount} · belum dibayar',
    },
    company_vendor_payment_received: {
      title: '{name} sudah menerima pembayaran',
      body: '{amount}',
    },
    company_vendor_payment_voided: {
      title: 'Pembayaran untukmu dibatalkan',
      body: '{amount} · {group}',
    },
    company_vendor_payment_disputed: {
      title: '{name} bilang pembayaran belum diterima',
      body: '{amount} · {note}',
    },
    company_vendor_order_accepted: {
      title: '{name} menerima pesananmu',
      body: 'Pesanan #{count}',
    },
    company_vendor_order_rejected: {
      title: '{name} menolak pesananmu',
      body: 'Pesanan #{count}',
    },
    company_vendor_order_delivered: {
      title: '{name} mengirimkan pesananmu',
      body: 'Pesanan #{count}',
    },
    company_vendor_order_received: {
      title: '{name} menandai pesananmu sudah diterima',
      body: 'Pesanan #{count}',
    },
    company_vendor_bill_due: {
      title: 'Tagihan {name} jatuh tempo besok',
      body: '{amount} · {group}',
    },
    company_vendor_bill_overdue: {
      title: 'Tagihan {name} sudah terlambat',
      body: '{amount} · terlambat {count} hari',
    },
    company_vendor_bills_summary: {
      title: '{count} tagihan pemasok perlu perhatian',
      body: 'Segera jatuh tempo atau terlambat di {group}',
    },
  },
  email: {
    confirmAction: 'Konfirmasi kamu sudah menerimanya',
    openAction: 'Buka Waves',
    why: 'Kamu menerima ini karena {group} di Waves.',
    promoReason: 'Kamu menerima ini karena kamu memakai Waves.',
    securityReason: 'Kamu menerima ini karena ada yang masuk ke akun Waves-mu.',
    securityAction: 'Cek perangkatmu',
    securityBadge: 'Keamanan akun',
    securityLead:
      'Ada aktivitas masuk baru ke akun Waves-mu. Jika itu kamu, tidak perlu melakukan apa-apa. Jika bukan, keluarkan perangkat itu dan ubah cara masukmu.',
    securityDevice: 'Perangkat',
    securitySystem: 'Sistem operasi',
    securityTime: 'Waktu',
    securityManage:
      'Kamu bisa melihat dan mengeluarkan semua perangkat di akunmu lewat Waves › Pengaturan › Perangkat.',
    digestReason: 'Kamu menerima ini karena mengaktifkan ringkasan mingguan.',
    digestBadge: 'Ringkasan Mingguan',
    digestHeadline: 'Minggumu di {brand}',
    digestLead: 'Ini ringkasan singkat pengeluaranmu minggu lalu.',
    digestExpenses: 'pengeluaran',
    digestSpent: 'total dibelanjakan',
    unsubscribe: 'Hentikan email seperti ini',
    signature: 'Waves',
    openInApp: 'Buka aplikasi Waves di ponselmu untuk melihatnya.',
    stopInApp:
      'Untuk menghentikan email ini, buka Waves › Pengaturan › Notifikasi dan matikan “Kirimi saya email”.',
  },
};

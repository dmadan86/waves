import type { CopyStrings } from './copy';

export const de: CopyStrings = {
  money: {
    owedToYou: 'Du bekommst {amount}',
    youOwe: 'Du schuldest {amount}',
    settled: 'Alles ausgeglichen',
    netPositive: 'Insgesamt bekommst du {amount}',
    netNegative: 'Dein Saldo ist {amount}',
  },
  partialOf: '{amount} von {owed}',
  notificationFallbacks: {
    description: 'Eine Ausgabe',
    group: 'deine Gruppe',
  },
  notifications: {
    expense_added: {
      title: '{actor}: Ausgabe hinzugefügt',
      body: '{description} · {amount} in {group}',
    },
    expense_edited: {
      title: '{actor} hat eine Ausgabe geändert',
      body: '{description} in {group}',
    },
    expense_deleted: {
      title: '{actor} hat eine Ausgabe entfernt',
      body: '{description} in {group}',
    },
    you_owe: {
      title: 'Du schuldest {amount}',
      body: '{description} in {group}',
    },
    settlement_initiated: {
      title: '{actor} hat dir {amount} gezahlt',
      body: 'Tippe, um den Erhalt zu bestätigen',
    },
    settlement_confirm_request: {
      title: '{actor} sagt, du hast {amountOf} bekommen',
      body: 'Bestätige, damit dein Saldo stimmt',
    },
    settlement_confirmed: {
      title: 'Ausgeglichen mit {actor}',
      body: '{amount} in {group}',
    },
    settlement_cancelled: {
      title: '{actor} hat eine Zahlung zurückgezogen',
      body: '{amount} in {group} ist wieder offen',
    },
    settlement_disputed: {
      title: '{actor} hat es nicht erhalten',
      body: '{amount} in {group} – frag kurz nach',
    },
    nudge: {
      title: 'Kleiner Schubs von {actor}',
      body: '{amount} offen in {group}',
    },
    ghost_claimed: {
      title: '{actor} ist {group} beigetreten',
      body: 'Frühere Ausgaben sind jetzt verknüpft',
    },
    group_invite_accepted: {
      title: '{actor} ist {group} beigetreten',
      body: 'Sag Hallo',
    },
    digest_daily: {
      title: 'Heute in {group}',
      body: '{count} Änderungen · dein Saldo: {amount}',
    },
    trip_nudge_morning: {
      title: 'Noch was von gestern?',
      body: 'Erfasse, was du für {group} ausgegeben hast, solange du es noch weißt',
    },
    trip_nudge_evening: {
      title: 'Bevor du es vergisst',
      body: 'Was hast du heute für {group} bezahlt?',
    },
    expense_disputed: {
      title: '{actor} meint, da stimmt was nicht',
      body: '{description} in {group} – schau mal rein',
    },
    expense_dispute_resolved: {
      title: 'Deine Korrektur wurde beantwortet',
      body: '{description} in {group}',
    },
    ghost_claim_requested: {
      title: 'Jemand möchte {group} beitreten',
      body: 'Laut Angabe: {name}. Nichts ändert sich, bis du bestätigst.',
    },
    ghost_claim_approved: {
      title: 'Du bist in {group}',
      body: 'Alles unter {name} Erfasste gehört jetzt dir',
    },
    ghost_claim_declined: {
      title: 'Nicht bestätigt',
      body: '{group} hat diesen Platz nicht bestätigt. Du kannst trotzdem als du selbst beitreten.',
    },
    member_link_requested: {
      title: 'Laut {actor} bist du {name} in {group}',
      body: 'Nimm an, um den Platz und die Einträge zu übernehmen. Nicht du? Sag es.',
    },
    member_link_accepted: {
      title: '{actor} hat bestätigt: {name}',
      body: 'Alles unter diesem Namen in {group} gehört jetzt dieser Person.',
    },
    member_link_declined: {
      title: '{actor} sagt: nicht {name}',
      body: '{name} in {group} bleibt unverändert.',
    },
    member_linked: {
      title: 'Alles unter {name} gehört jetzt dir',
      body: 'Ein Admin von {group} sagt, das bist du.',
    },
    group_added: {
      title: '{actor} hat dich zu {group} hinzugefügt',
      body: 'Tippe, um die Gruppe zu öffnen',
    },
    group_invite: {
      title: '{actor} möchte dich zu {group} hinzufügen',
      body: 'Tippe zum Beitreten oder Ablehnen',
    },
    member_removed: {
      title: 'Du wurdest aus {group} entfernt',
      body: 'Deine früheren Ausgaben bleiben im Gruppenverlauf',
    },
    new_device_login: {
      title: 'Neue Anmeldung auf {device}',
      body: 'Warst du das nicht? Melde das Gerät ab und ändere deine Anmeldung.',
    },
    digest_weekly: {
      title: 'Deine Woche mit Waves',
      body: '{count} Ausgaben · {amount}',
    },
    resplit: {
      title: '{actor} hat deine Anteile verschoben',
      body: '{actor} hat deinen Anteil an {count} Ausgaben in {group} auf die anderen Mitglieder verteilt. Dein Saldo dort ist jetzt {amount}.',
    },
    rent_recorded: {
      title: '{actor} hat erhaltene Miete erfasst',
      body: '{group}',
    },
    family_reminder: {
      title: 'Du hast eine neue Erinnerung',
      body: 'Du hast eine neue Erinnerung',
    },
    group_import: {
      title: '{actor} hat Ausgaben importiert',
      body: '{count} Ausgaben zu {group} hinzugefügt',
    },
    company_leave_requested: {
      title: '{name} hat Urlaub beantragt',
      body: 'Tippe zum Prüfen in {group}',
    },
    company_leave_approved: {
      title: 'Dein Urlaub wurde genehmigt',
      body: '{group}',
    },
    company_leave_rejected: {
      title: 'Dein Urlaub wurde abgelehnt',
      body: '{group}',
    },
    company_claim_submitted: {
      title: '{name} hat eine Ausgabe eingereicht',
      body: '{amount} · {description}',
    },
    company_claim_approved: {
      title: 'Deine Ausgabe wurde genehmigt',
      body: '{amount} · {description}',
    },
    company_claim_rejected: {
      title: 'Deine Ausgabe wurde abgelehnt',
      body: '{amount} · {description}',
    },
    company_claim_reimbursed: {
      title: 'Dir wurden {amount} erstattet',
      body: 'Zurückgezahlt in {group}',
    },
    company_payment: {
      title: 'Eine Zahlung für dich wurde erfasst',
      body: '{amount} · {group}',
    },
    company_payment_undone: {
      title: 'Eine Zahlung an dich wurde rückgängig gemacht',
      body: '{description}',
    },
    company_task_assigned: {
      title: 'Du hast eine Aufgabe bekommen',
      body: '{description}',
    },
    company_task_done: {
      title: 'Eine Aufgabe wurde erledigt',
      body: '{description}',
    },
    company_task_blocked: {
      title: 'Eine Aufgabe ist blockiert',
      body: '{description}',
    },
    company_event: {
      title: 'Kalender: {description}',
      body: 'Du bist dabei · {group}',
    },
    company_estimate_accepted: {
      title: 'Angebot angenommen',
      body: '{description} · {amount}',
    },
    company_estimate_declined: {
      title: 'Angebot abgelehnt',
      body: '{description} · {amount}',
    },
    company_bill_paid: {
      title: 'Eine Rechnung wurde voll bezahlt',
      body: '{description} · {amount}',
    },
    company_ticket_assigned: {
      title: 'Dir wurde eine Beschwerde zugewiesen',
      body: '{description}',
    },
    company_ticket_resolved: {
      title: 'Deine Beschwerde wurde gelöst',
      body: '{description}',
    },
    company_vendor_payment: {
      title: 'Eine Zahlung für dich wurde erfasst',
      body: '{amount} · {group}',
    },
    company_vendor_order: {
      title: 'Du hast eine neue Bestellung',
      body: '{group}',
    },
    company_vendor_bill_submitted: {
      title: '{name} hat eine Rechnung gesendet',
      body: '{amount} · wartet auf deine Bestätigung',
    },
    company_vendor_bill_confirmed: {
      title: 'Deine Rechnung wurde bestätigt',
      body: '{amount} · {group}',
    },
    company_vendor_bill_rejected: {
      title: 'Deine Rechnung wurde abgelehnt',
      body: '{amount} · {note}',
    },
    company_vendor_bill_reply: {
      title: '{name}: Antwort zu abgelehnter Rechnung',
      body: '{note}',
    },
    company_vendor_bill_remind: {
      title: '{name} fragt nach einer Rechnung',
      body: '{amount} · noch offen',
    },
    company_vendor_payment_received: {
      title: '{name} hat die Zahlung erhalten',
      body: '{amount}',
    },
    company_vendor_payment_voided: {
      title: 'Eine Zahlung an dich wurde storniert',
      body: '{amount} · {group}',
    },
    company_vendor_payment_disputed: {
      title: '{name}: Zahlung nicht erhalten',
      body: '{amount} · {note}',
    },
    company_vendor_order_accepted: {
      title: '{name} hat deine Bestellung angenommen',
      body: 'Bestellung Nr. {count}',
    },
    company_vendor_order_rejected: {
      title: '{name} hat deine Bestellung abgelehnt',
      body: 'Bestellung Nr. {count}',
    },
    company_vendor_order_delivered: {
      title: '{name} hat deine Bestellung geliefert',
      body: 'Bestellung Nr. {count}',
    },
    company_vendor_order_received: {
      title: '{name}: Bestellung als erhalten markiert',
      body: 'Bestellung Nr. {count}',
    },
    company_vendor_bill_due: {
      title: 'Rechnung von {name} ist morgen fällig',
      body: '{amount} · {group}',
    },
    company_vendor_bill_overdue: {
      title: 'Rechnung von {name} ist überfällig',
      body: '{amount} · {count} Tag(e) verspätet',
    },
    company_vendor_bills_summary: {
      title: '{count} Lieferantenrechnungen offen',
      body: 'Bald fällig oder überfällig in {group}',
    },
  },
  email: {
    confirmAction: 'Erhalt bestätigen',
    openAction: 'Waves öffnen',
    why: 'Du bekommst das wegen {group} auf Waves.',
    promoReason: 'Du bekommst das, weil du Waves nutzt.',
    securityReason: 'Du bekommst das, weil sich jemand in deinem Waves-Konto angemeldet hat.',
    securityAction: 'Deine Geräte prüfen',
    securityBadge: 'Kontosicherheit',
    securityLead:
      'Wir haben eine neue Anmeldung in deinem Waves-Konto bemerkt. Warst du das, ist nichts zu tun. Wenn nicht, melde das Gerät ab und ändere deine Anmeldung.',
    securityDevice: 'Gerät',
    securitySystem: 'Betriebssystem',
    securityTime: 'Zeit',
    securityManage:
      'Alle Geräte deines Kontos kannst du unter Waves › Einstellungen › Geräte ansehen und abmelden.',
    digestReason: 'Du bekommst das, weil du die Wochenübersicht eingeschaltet hast.',
    digestBadge: 'Wochenübersicht',
    digestHeadline: 'Deine Woche mit {brand}',
    digestLead: 'Hier ein kurzer Überblick über deine Ausgaben der letzten Woche.',
    digestExpenses: 'Ausgaben',
    digestSpent: 'insgesamt ausgegeben',
    unsubscribe: 'Solche E-Mails abbestellen',
    signature: 'Waves',
    openInApp: 'Öffne die Waves-App auf deinem Handy, um das zu sehen.',
    stopInApp:
      'Um diese E-Mails zu stoppen, öffne Waves › Einstellungen › Mitteilungen und schalte „E-Mails an mich“ aus.',
  },
};

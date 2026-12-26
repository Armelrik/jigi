/** Efface de l'appareil les brouillons et messages en attente. */
export function clearLocal() { try { Object.keys(localStorage).filter((k) => /^jigi-(outbox|brouillon):/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* stockage refusé */ } }

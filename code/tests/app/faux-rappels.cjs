// Remplace les notifications du système par une liste, pour les tests.
const { Notification } = require('electron');
globalThis.seen = [];
Notification.isSupported = () => true;
Notification.prototype.close = function () { this.closed = true; };
Notification.prototype.show = function () { globalThis.seen.push(this); };

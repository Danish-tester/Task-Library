export type BrowserNotificationState = NotificationPermission | 'unsupported';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): BrowserNotificationState {
  if (!isNotificationSupported()) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationState> {
  if (!isNotificationSupported()) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function sendDesktopNotification(title: string, body: string): boolean {
  if (!isNotificationSupported() || window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    new window.Notification(title, {
      body,
      tag: `daily-assistant-${title}`,
    });
    return true;
  } catch {
    return false;
  }
}

// Push subscriptions are user-controlled. Never send server-side requests to
// arbitrary endpoints: they could target internal services or other websites.
export function isTrustedPushEndpoint(subscription) {
  if (!subscription || typeof subscription !== 'object' || typeof subscription.endpoint !== 'string' || subscription.endpoint.length > 2048) return false;
  try {
    const url = new URL(subscription.endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
    const host = url.hostname.toLowerCase();
    return host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'web.push.apple.com' || host.endsWith('.push.apple.com') ||
      host === 'notify.windows.com' || host.endsWith('.notify.windows.com');
  } catch {
    return false;
  }
}

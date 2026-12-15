export type Tab = 'home' | 'wallet' | 'device' | 'protect';

export type Route =
  | { name: Tab }
  | { name: 'settings' }
  | { name: 'wallet'; mode?: 'approve' | 'compare' | 'watch' | 'quantum' }
  | { name: 'protect'; mode?: 'link' | 'email' };

export const isTab = (r: Route): r is { name: Tab } =>
  r.name === 'home' || r.name === 'wallet' || r.name === 'device' || r.name === 'protect';

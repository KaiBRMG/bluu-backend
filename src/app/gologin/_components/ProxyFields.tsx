'use client';

import { Input, Label, TextField } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import type { GoLoginProxyMode } from '@/lib/gologin/types';

/**
 * A proxy as it is being typed. `port` stays a string until submission so a
 * half-typed value is not coerced to 0 under the cursor.
 */
export interface ProxyDraft {
  enabled: boolean;
  mode: GoLoginProxyMode;
  host: string;
  port: string;
  username: string;
  password: string;
  /**
   * Edit only: a password is stored on the profile and the manager has not typed
   * a new one. The stored secret never reaches this window, so "keep it" is a
   * flag rather than a value.
   */
  keepPassword: boolean;
}

export const EMPTY_PROXY: ProxyDraft = {
  enabled: true,
  mode: 'http',
  host: '',
  port: '',
  username: '',
  password: '',
  keepPassword: false,
};

/** The body a route expects, or null when the proxy is off. */
export function proxyPayload(draft: ProxyDraft) {
  if (!draft.enabled) return null;
  return {
    mode: draft.mode,
    host: draft.host.trim(),
    port: Number(draft.port),
    username: draft.username.trim(),
    // Omitted means "keep the stored password" — see `GoLoginProxyInput`.
    ...(draft.keepPassword ? {} : { password: draft.password }),
  };
}

/** The IP and port are filled in enough to save. */
export function proxyComplete(draft: ProxyDraft): boolean {
  const port = Number(draft.port);
  return !!draft.host.trim() && Number.isInteger(port) && port >= 1 && port <= 65535;
}

/** Everything that identifies a proxy draft — two drafts with one key are the same proxy. */
export function proxyKey(draft: ProxyDraft): string {
  return [draft.mode, draft.host.trim(), draft.port, draft.username.trim(), draft.keepPassword ? '(kept)' : draft.password].join('\u0000');
}

/** `host:port:user:pass` — the line most proxy providers hand out. */
const PROVIDER_LINE = /^([^\s:]+):(\d{1,5})(?::([^:\s]*))?(?::(\S*))?$/;

/**
 * The proxy half of New Profile and Edit Profile.
 *
 * There is **no "Ping proxy"** (removed 2026-09-30). It tested the proxy from
 * Bluu's server, and the team's proxies are private — they only admit the
 * operators' own connections — so it failed on working proxies and could not be
 * made to pass. The real test is the one GoLogin's SDK runs at launch, and a
 * failure there is reported on the row as a proxy failure (see page.tsx).
 */
export default function ProxyFields({ draft, onChange, isDisabled }: {
  draft: ProxyDraft;
  onChange: (next: ProxyDraft) => void;
  isDisabled?: boolean;
}) {
  const set = (patch: Partial<ProxyDraft>) => onChange({ ...draft, ...patch });

  /**
   * Paste `host:port:user:pass` into the IP field and it fills all four. It is
   * the format providers sell proxies in, and retyping four fields from one line
   * is where a transposed digit comes from.
   */
  const onHostPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text').trim();
    const match = PROVIDER_LINE.exec(text);
    if (!match) return;
    event.preventDefault();
    set({
      host: match[1],
      port: match[2],
      username: match[3] ?? draft.username,
      password: match[4] ?? draft.password,
      keepPassword: match[4] !== undefined ? false : draft.keepPassword,
    });
  };

  const field = { fullWidth: true, variant: 'secondary' as const, isDisabled };

  return (
    <div className="flex flex-col gap-4">
      <Segmented
        aria-label="Connection"
        value={draft.enabled ? 'proxy' : 'none'}
        options={[{ value: 'proxy', label: 'Through a proxy' }, { value: 'none', label: 'Without proxy' }]}
        onChange={(value) => set({ enabled: value === 'proxy' })}
        isDisabled={isDisabled}
      />
      {!draft.enabled ? (
        // Said, because this choice exposes something: with no proxy the site
        // sees the IP of whichever desk launches it.
        <p className="text-sm text-muted">
          The profile will connect from the IP of whichever computer launches it. Only choose this for a
          profile that holds no account tied to a location.
        </p>
      ) : (
        <>
          <Segmented<GoLoginProxyMode>
            aria-label="Protocol"
            value={draft.mode}
            options={[{ value: 'http', label: 'HTTP' }, { value: 'socks5', label: 'SOCKS5' }]}
            onChange={(mode) => set({ mode })}
            isDisabled={isDisabled}
          />
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
            <TextField {...field} value={draft.host} onChange={(host) => set({ host })} autoComplete="off" spellCheck="false">
              <Label>IP address or host</Label>
              <Input placeholder="203.0.113.7" onPaste={onHostPaste} />
            </TextField>
            <TextField
              {...field} value={draft.port} inputMode="numeric" autoComplete="off"
              onChange={(port) => set({ port: port.replace(/\D/g, '').slice(0, 5) })}
            >
              <Label>Port</Label>
              <Input placeholder="8080" className="tabular-nums" />
            </TextField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <TextField {...field} value={draft.username} onChange={(username) => set({ username })} autoComplete="off" spellCheck="false">
              <Label>Username</Label>
              <Input />
            </TextField>
            <TextField
              {...field}
              // `password` because this window is routinely on a shared screen.
              type="password" autoComplete="new-password"
              value={draft.keepPassword ? '' : draft.password}
              onChange={(password) => set({ password, keepPassword: false })}
            >
              <Label>Password</Label>
              <Input placeholder={draft.keepPassword ? 'Unchanged' : undefined} />
            </TextField>
          </div>
          <p className="text-xs text-muted">
            Paste a whole host:port:user:pass line into the IP field to fill all four. The proxy is tested
            when the profile is first launched.
          </p>
        </>
      )}
    </div>
  );
}

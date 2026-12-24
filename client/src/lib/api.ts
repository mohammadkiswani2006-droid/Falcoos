// Talks to the .NET server. All rules, reading and scheduling happen there; the browser only shows the result.
import { useEffect, useState } from 'react';
import { useAppStore } from '../store/useAppStore';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function send<T>(method: string, path: string, body?: BodyInit, type?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, body, headers: type ? { 'Content-Type': type } : undefined });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const text = await res.text();
  if (!res.ok) {
    let message = '';
    try {
      message = JSON.parse(text).error ?? '';
    } catch {
      // not every error has a JSON body
    }
    throw new ApiError(res.status, message);
  }
  return (text ? JSON.parse(text) : null) as T;
}

export const api = {
  get: <T>(path: string) => send<T>('GET', path),
  post: <T = null>(path: string, body: unknown = {}) => send<T>('POST', path, JSON.stringify(body), 'application/json'),
  put: <T = null>(path: string, body: unknown) => send<T>('PUT', path, JSON.stringify(body), 'application/json'),
  remove: <T = null>(path: string) => send<T>('DELETE', path),
  upload: <T>(path: string, file: File) =>
    send<T>('POST', `${path}?name=${encodeURIComponent(file.name)}`, file, 'application/octet-stream'),
};

/** Loads from the server, and again whenever the request or the student's data changes. A null path loads nothing. */
export function useApi<T>(path: string | null, body?: unknown): { data: T | null; status: number | null } {
  const version = useAppStore((s) => s.version);
  const key = path === null ? null : JSON.stringify([path, body]);
  const [state, setState] = useState<{ key: string | null; data: T | null; status: number | null }>({
    key: null,
    data: null,
    status: null,
  });

  useEffect(() => {
    if (key === null) return;
    let current = true;
    const [url, content] = JSON.parse(key);
    (content == null ? api.get<T>(url) : api.post<T>(url, content))
      .then((data) => current && setState({ key, data, status: 200 }))
      .catch((e: ApiError) => current && setState({ key, data: null, status: e.status }));
    return () => {
      current = false;
    };
  }, [key, version]);

  // During a reload the previous answer to the same request stays on the page.
  return key !== null && state.key === key ? state : { data: null, status: null };
}

'use client';

// Shown only when the root layout itself fails, so it can't rely on the app's styles.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#f7f7f7', color: '#171717', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>The app couldn’t load.</h1>
          <p style={{ margin: '0 0 20px', color: '#555', lineHeight: 1.5 }}>Reload to try again. Your saved fonts are stored in this browser and are safe.</p>
          <button
            type="button"
            onClick={reset}
            style={{ minHeight: 44, padding: '0 18px', border: 0, borderRadius: 12, background: '#171717', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
          >
            Reload
          </button>
          {error.digest ? <p style={{ marginTop: 16, fontSize: 12, color: '#777', fontFamily: 'ui-monospace, monospace' }}>Digest {error.digest}</p> : null}
        </div>
      </body>
    </html>
  );
}

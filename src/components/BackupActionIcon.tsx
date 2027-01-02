/** Compact, theme-aware action marks for the backup centre. */
export function BackupActionIcon({ kind }: { kind: 'cloud-upload' | 'cloud-download' | 'file-upload' | 'file-download' | 'import' | 'merge' }) {
  const cloud = kind.startsWith('cloud')
  const up = kind.endsWith('upload')
  return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'import' ? <path d="M4 4h7v5M4 4v16h16v-7M20 4v8h-8m8-8-9 9"/> : kind === 'merge' ? <>
      <circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/>
      <path d="M6 8.5v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-2M12 13.5v2"/>
    </> : <>
      {cloud ? <path d="M7 18H6a5 5 0 0 1-1-9.9 7 7 0 0 1 13.4 1.4A4.3 4.3 0 0 1 18 18h-1"/> : <path d="M14 2H5v20h14V7l-5-5v5h5"/>}
      {up ? <path d="M12 20v-9m-4 4 4-4 4 4"/> : <path d="M12 10v9m-4-4 4 4 4-4"/>}
    </>}
  </svg>
}

/** What a backup, restore or file import is doing now, in words and as a share. */
export type TransferStep = 'prepare' | 'upload' | 'check' | 'download' | 'open' | 'replace'

export interface TransferProgress {
  step: TransferStep
  /** Bytes for a transfer, or a share from 0 to 1 with a total of 1. */
  loaded: number
  /** 0 while the size is not known. */
  total: number
}

/** Announced once per step. The changing numbers stay out of it. */
export const TRANSFER_STEP_LABEL: Record<TransferStep, string> = {
  prepare: 'Preparing a complete backup…',
  upload: 'Uploading the backup…',
  check: 'Checking the uploaded backup…',
  download: 'Downloading the backup…',
  open: 'Checking the backup…',
  replace: 'Replacing local data…',
}

export function transferPercent(progress: TransferProgress | null): number | null {
  if (!progress || progress.total <= 0) return null
  return Math.min(100, Math.floor((progress.loaded / progress.total) * 100))
}

export function transferAmount({ step, loaded, total }: TransferProgress): string | null {
  if ((step !== 'upload' && step !== 'download') || total <= 0) return null
  const large = total >= 100 * 1024
  const amount = (bytes: number) => (bytes / (large ? 1024 * 1024 : 1024)).toFixed(large ? 1 : 0)
  return `${amount(Math.min(loaded, total))} of ${amount(total)} ${large ? 'MB' : 'KB'}`
}

export function backupProgressLabel(percent: number | null | undefined): string {
  return percent == null ? 'Backup in progress' : `Backup in progress, ${percent}%`
}

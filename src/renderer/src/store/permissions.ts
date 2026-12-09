import { PdfPermissionFlag } from '@embedpdf/models'
import type { SecurityInfo } from '../engine/types'
import { useWorkspace } from './workspace'

/** What a document's owner can allow or forbid, in terms of what this app does. */
export type Permission = 'annotate' | 'forms' | 'assemble' | 'modify' | 'copy'

const WORDS: Record<Permission, string> = {
  annotate: 'adding comments',
  forms: 'filling in forms',
  assemble: 'changing pages',
  modify: 'editing the document',
  copy: 'copying content'
}

/** True when the document's protection allows `permission` (always, if it is not protected or the owner has unlocked it). */
export function isAllowed(security: SecurityInfo | undefined, permission: Permission): boolean {
  if (!security || !security.encrypted || security.ownerUnlocked) return true
  const has = (flag: PdfPermissionFlag): boolean => (security.permissions & flag) !== 0
  switch (permission) {
    case 'annotate':
      return has(PdfPermissionFlag.ModifyAnnotations)
    case 'forms':
      return has(PdfPermissionFlag.FillForms) || has(PdfPermissionFlag.ModifyAnnotations)
    case 'assemble':
      return has(PdfPermissionFlag.AssembleDocument) || has(PdfPermissionFlag.ModifyContents)
    case 'modify':
      return has(PdfPermissionFlag.ModifyContents)
    case 'copy':
      return has(PdfPermissionFlag.CopyContents)
  }
}

/** Checks a tab's permission, telling the user why when it is refused. Resolves to true when allowed. */
export function guard(tabId: string, permission: Permission): boolean {
  const info = useWorkspace.getState().documents[tabId]
  if (!info || isAllowed(info.security, permission)) return true
  useWorkspace
    .getState()
    .notify(
      'warning',
      `The document owner has turned off ${WORDS[permission]}. Open Protect > Protect with password and enter the owner password to unlock.`
    )
  return false
}

/** True when the protection can only be changed by someone with the owner password. */
export const isRestricted = (security: SecurityInfo | undefined): boolean =>
  !!security && security.encrypted && !security.ownerUnlocked

// --- Permission choices shown in the Protect dialog ---------------------------

export interface PermissionChoice {
  flag: PdfPermissionFlag
  label: string
}

export const PERMISSION_CHOICES: PermissionChoice[] = [
  { flag: PdfPermissionFlag.Print, label: 'Printing' },
  { flag: PdfPermissionFlag.PrintHighQuality, label: 'High-quality printing' },
  { flag: PdfPermissionFlag.ModifyContents, label: 'Editing the document' },
  { flag: PdfPermissionFlag.AssembleDocument, label: 'Inserting, deleting and rotating pages' },
  { flag: PdfPermissionFlag.ModifyAnnotations, label: 'Adding comments and signing' },
  { flag: PdfPermissionFlag.FillForms, label: 'Filling in form fields' },
  { flag: PdfPermissionFlag.CopyContents, label: 'Copying text and images' },
  { flag: PdfPermissionFlag.ExtractForAccessibility, label: 'Reading with a screen reader' }
]

/** The permission bits that are set in a file's flags, for showing its current settings. */
export const permissionSet = (permissions: number): number =>
  PERMISSION_CHOICES.reduce((bits, choice) => (permissions & choice.flag ? bits | choice.flag : bits), 0)

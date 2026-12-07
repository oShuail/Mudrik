// Platform shell around the client workspace (chat, prototype, edits). The workspace itself is unchanged.
import type {ReactNode} from 'react';
import AppShell from '../../components/platform/AppShell';

export default function WorkspaceLayout({children}: {children: ReactNode}) {
  return <AppShell active="chat" requires="client">{children}</AppShell>;
}

// The client stage around the workspace (chat, prototype, edits): no sidebar, the preview is the hero.
import type {ReactNode} from 'react';
import AppShell from '../../components/platform/AppShell';

export default function WorkspaceLayout({children}: {children: ReactNode}) {
  return <AppShell active="chat" requires="client" stage>{children}</AppShell>;
}

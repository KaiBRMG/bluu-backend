import { PromptLibraryProvider } from '@/contexts/PromptLibraryContext';

/** The Prompt Library's provider and components, on this library's own data. */
export default function VisualCaptionLibraryLayout({ children }: { children: React.ReactNode }) {
  return <PromptLibraryProvider library="captions">{children}</PromptLibraryProvider>;
}

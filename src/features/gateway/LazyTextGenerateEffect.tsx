import { TextGenerateEffect } from '@/components/ui/text-generate-effect';

export default function LazyTextGenerateEffect({
  words,
  className,
}: {
  words: string;
  className?: string;
}) {
  return <TextGenerateEffect words={words} className={className} />;
}

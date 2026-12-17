export default function AccentText({ text }: { text: string }) {
  return <>{text.slice(0, -1)}<em>{text.slice(-1)}</em></>;
}

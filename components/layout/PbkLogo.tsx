import Image from "next/image";

export function PbkLogo({ className, sizes }: { className: string; sizes: string }) {
  return (
    <span className={`block shrink-0 rounded-md bg-white px-2 py-1.5 ${className}`}>
      <Image src="/pbk-logo.png" width={1500} height={548} alt="Pickleball Kingdom"
        className="h-auto w-full" sizes={sizes} />
    </span>
  );
}

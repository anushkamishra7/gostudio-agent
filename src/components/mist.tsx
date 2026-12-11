import Image from "next/image";
import alps from "@/assets/alps.jpg";

// The same alpine photograph as the public pages, faded into the bottom of the studio sheet so the
// app and the site read as one place. Decorative: hidden from assistive tech, never takes clicks.
export function MistLandscape() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[55%] opacity-45 [[data-palette=mist-dark]_&]:opacity-25"
      style={{
        maskImage: "linear-gradient(to top, #000 20%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to top, #000 20%, transparent 100%)",
      }}
    >
      <Image src={alps} alt="" fill unoptimized sizes="100vw" className="object-cover object-[50%_75%]" />
    </div>
  );
}

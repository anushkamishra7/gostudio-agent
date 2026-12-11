import Image from "next/image";
import alps from "@/assets/alps.jpg";

// The alpine photograph behind the public pages (AI-upscaled 4x with Real-ESRGAN to 2944px,
// served as is so it is not compressed again), full bleed, with a white mist so dark text stays
// readable. "veil" adds an even wash for form pages; "centre" puts the mist behind text that sits
// in the middle of the screen instead of at the top.
// "develop" plays the front page's load sequence: the picture starts as a soft, grainy draft and
// resolves in steps, the way a generated image does (see globals.css).
export function Backdrop({ veil = false, centre = false, develop = false }: { veil?: boolean; centre?: boolean; develop?: boolean }) {
  return (
    <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden bg-sunken">
      <Image
        src={alps}
        alt=""
        fill
        preload
        unoptimized
        sizes="100vw"
        placeholder="blur"
        className={`object-cover object-[50%_70%] ${develop ? "develop-photo" : ""}`}
      />
      {develop && (
        <>
          <Image src={alps} alt="" fill unoptimized sizes="100vw" className="develop-veil object-cover object-[50%_70%]" />
          <div className="develop-grain absolute inset-0" />
        </>
      )}
      {centre ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-white/10 via-40% to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_38%_at_50%_50%,rgb(255_255_255/0.72),rgb(255_255_255/0.35)_55%,transparent_100%)]" />
        </>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-b from-white/85 via-white/50 via-50% to-transparent to-75%" />
      )}
      {veil && <div className="absolute inset-0 bg-white/30" />}
    </div>
  );
}

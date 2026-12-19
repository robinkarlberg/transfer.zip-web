import poster from "@/img/ProductDemoPoster.webp"

export default function LandingVideo() {
  return (
    <div id="why-choose-us" className="bg-white px-6 py-16 sm:py-24 lg:px-8">
      <video
        aria-label="Transfer.zip demo"
        width={poster.width}
        height={poster.height}
        className="mx-auto w-full max-w-4xl rounded-xl"
        controls
        loop
        playsInline
        preload="none"
        poster={poster.src}
      >
        <source src="/img/ProductDemo.mp4" type="video/mp4" />
      </video>
    </div>
  )
}

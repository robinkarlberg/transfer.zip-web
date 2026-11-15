import { getImageProps } from "next/image"

const { props: poster } = getImageProps({
  src: "/img/ProductDemoScreenshot.png",
  alt: "",
  width: 896,
  height: 531,
})

export default function LandingVideo() {
  return (
    <div id="why-choose-us" className="bg-white px-6 py-16 sm:py-24 lg:px-8">
      <video
        aria-label="Transfer.zip demo"
        width={2432}
        height={1442}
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

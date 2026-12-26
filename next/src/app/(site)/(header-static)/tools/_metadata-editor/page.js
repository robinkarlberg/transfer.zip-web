import ToolLayout from "@/components/ToolLayout";
import MetadataEditorTool from "@/components/tools/MetadataEditorTool";
import RelatedLinks from "@/components/RelatedLinks";

export const metadata = {
  title: "File Metadata Editor | Transfer.zip",
  description: "Edit image EXIF metadata or the tags of MP3, FLAC, M4A, Ogg and WAV files privately in your browser without uploading.",
  openGraph: {
    title: "File Metadata Editor | Transfer.zip",
    description: "Edit image EXIF metadata or the tags of MP3, FLAC, M4A, Ogg and WAV files privately in your browser without uploading.",
    images: ["https://cdn.transfer.zip/og.png"],
  },
};

export default function Page() {
  return (
    <div>
      <ToolLayout heroTitle={<span><span className="text-primary">Edit file metadata</span> online</span>} heroSubtitle="Change any EXIF tag or audio metadata privately in your browser.">
        <MetadataEditorTool />
      </ToolLayout>
      <div className="mx-auto max-w-7xl px-6 lg:px-8 mb-16">
        <div className="mt-16">
          <h2 className="inline-block text-2xl mb-4 font-bold">About this tool</h2>
          <p className="text-lg mb-2">Edit any EXIF field such as camera settings or GPS coordinates, and update the title, artist, album, year, track and genre of your MP3, FLAC, M4A, Ogg, Opus, WMA and WAV files.</p>
          <p className="text-lg mb-2"><b>Your files never leave your computer</b> - everything is processed in your browser.</p>
        </div>
        <div className="mt-16">
          <RelatedLinks currentSlug="metadata-editor" />
        </div>
      </div>
    </div>
  );
}

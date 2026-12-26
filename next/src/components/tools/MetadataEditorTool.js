"use client";

import { useState } from 'react';
import FileUpload from "../elements/FileUpload";
import { downloadBlob } from "@/lib/utils";
import { AUDIO_TAG_FIELDS, readAudioTags, writeAudioTags } from "@/lib/client/audioTags";

export default function MetadataEditorTool() {
  const [file, setFile] = useState(null);
  const [info, setInfo] = useState(null);
  const [fields, setFields] = useState([]);
  const [tags, setTags] = useState({});
  const [error, setError] = useState(null);

  const handleFiles = async (files) => {
    if (!files.length) return;
    const f = files[0];
    setFile(f);
    setInfo(null);
    setError(null);
    if (f.type.startsWith('image/')) {
      await new Promise(res => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/piexifjs';
        s.onload = res;
        document.head.appendChild(s);
      });
      const reader = new FileReader();
      reader.onload = () => {
        const exif = window.piexif.load(reader.result);
        const flds = [];
        ['0th','Exif','GPS','1st'].forEach(sec => {
          const secData = exif[sec];
          if (!secData) return;
          for (const tag in secData) {
            const info = window.piexif.TAGS[sec][tag];
            const name = info ? info.name : tag;
            let val = secData[tag];
            if (typeof val === 'object') val = JSON.stringify(val);
            flds.push({ section: sec, tag, name, value: String(val) });
          }
        });
        setFields(flds);
        setInfo({type:'image', dataURL: reader.result, exif});
      };
      reader.readAsDataURL(f);
    } else {
      setFields([]);
      try {
        const { metadata, values } = await readAudioTags(f);
        setTags(values);
        setInfo({type:'audio', metadata});
      } catch (err) {
        console.error(err);
        setError('This file could not be read as an image or audio file.');
      }
    }
  };

  const saveImage = () => {
    const exif = JSON.parse(JSON.stringify(info.exif));
    fields.forEach(f => {
      let val = f.value;
      try {
        val = JSON.parse(val);
      } catch {
        const num = Number(val);
        if (!Number.isNaN(num)) val = num;
      }
      if (!exif[f.section]) exif[f.section] = {};
      exif[f.section][f.tag] = val;
    });
    const exifStr = window.piexif.dump(exif);
    const newDataURL = window.piexif.insert(exifStr, info.dataURL);
    const a = document.createElement('a');
    a.href = newDataURL;
    a.download = file.name.replace(/\.jpe?g$/i, '_meta.jpg');
    a.click();
  };

  const saveAudio = async () => {
    setError(null);
    try {
      const data = await writeAudioTags(file, info.metadata, tags);
      downloadBlob(new Blob([data], { type: file.type }), file.name.replace(/(\.[^.]+)?$/, '_meta$1'));
    } catch (err) {
      console.error(err);
      setError(`The file could not be saved: ${err.message}`);
    }
  };

  return (
    <div>
      <div className="mx-auto max-w-sm">
        <FileUpload onFiles={handleFiles} buttonText="Select file" singleFile />
      </div>
      {info?.type==='image' && (
        <div className="mt-4 space-y-2">
          {fields.map((f, idx) => (
            <label key={idx} className="block">
              {f.section} {f.name}
              <input
                className="border rounded p-2 w-full"
                value={f.value}
                onChange={e => {
                  const newFields = [...fields];
                  newFields[idx].value = e.target.value;
                  setFields(newFields);
                }}
              />
            </label>
          ))}
          <button onClick={saveImage} className="mt-2 border rounded p-2 bg-primary text-white">Save Image</button>
        </div>
      )}
      {info?.type==='audio' && (
        <div className="mt-4 space-y-2">
          {AUDIO_TAG_FIELDS.map(field => (
            <label key={field.key} className="block">{field.label} <input className="border p-2 rounded w-full" inputMode={field.numeric ? 'numeric' : undefined} value={tags[field.key]} onChange={e=>setTags({...tags, [field.key]: e.target.value})} /></label>
          ))}
          <button onClick={saveAudio} className="mt-2 border rounded p-2 bg-primary text-white">Save file</button>
        </div>
      )}
      {error && <p className="mt-4 text-red-600" role="alert">{error}</p>}
    </div>
  );
}

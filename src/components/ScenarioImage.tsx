import { useState } from "react";
import { MessageSquare } from "lucide-react";

interface ScenarioImageProps {
  src?: string;
  alt?: string;
  title: string;
  category: string;
  accentLabel?: string;
  className?: string;
}

export function ScenarioImage({
  src,
  alt,
  title,
  category,
  accentLabel,
  className = "aspect-[4/3] w-full",
}: ScenarioImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-slate-900 text-white p-6 flex flex-col justify-between relative overflow-hidden`}
      >
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>{category}</span>
          <MessageSquare className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>
        <div>
          {accentLabel && (
            <p className="text-xs text-sky-300 mb-1.5 font-medium">{accentLabel}</p>
          )}
          <p className="font-editorial text-xl font-medium leading-snug text-white">
            {title}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`${className} relative overflow-hidden bg-slate-200`}>
      <img
        src={src}
        alt={alt || title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

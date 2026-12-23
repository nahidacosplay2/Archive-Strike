using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;
using ArchiveStrike.Data;

namespace ArchiveStrike.Audio
{
    /// <summary>
    /// Plays Blue Archive Wiki ogg voicelines (free fan-game use) plus procedural SFX.
    /// Bundled Arisu_(Battle)_Gachaget.ogg is loaded from StreamingAssets as instant fallback.
    /// </summary>
    public class VoiceManager : MonoBehaviour
    {
        public static VoiceManager Instance { get; private set; }
        public AudioSource VoiceSource;
        public AudioSource SfxSource;
        public bool Muted;
        public System.Action<string, string> OnSubtitle;

        private readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();

        void Awake()
        {
            Instance = this;
            DontDestroyOnLoad(gameObject);
            VoiceSource = gameObject.AddComponent<AudioSource>();
            VoiceSource.playOnAwake = false;
            VoiceSource.spatialBlend = 0;
            SfxSource = gameObject.AddComponent<AudioSource>();
            SfxSource.playOnAwake = false;
            SfxSource.spatialBlend = 0;
            StartCoroutine(LoadBundledVoice());
        }

        IEnumerator LoadBundledVoice()
        {
            var path = Path.Combine(Application.streamingAssetsPath, GeneratedContent.BundledVoice);
            if (!File.Exists(path))
                path = Path.Combine(Application.dataPath, "..", GeneratedContent.BundledVoice);
            if (!File.Exists(path)) yield break;
            using (var req = UnityWebRequestMultimedia.GetAudioClip("file://" + path, AudioType.OGGVORBIS))
            {
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success)
                    clips[GeneratedContent.BundledVoice] = DownloadHandlerAudioClip.GetContent(req);
            }
        }

        public void PlayVoice(string voiceKey, string lineName = "Gachaget")
        {
            VoiceLine chosen = null;
            foreach (var v in GeneratedContent.Voices)
                if (v.VoiceKey == voiceKey && v.Name == lineName) { chosen = v; break; }
            if (chosen == null)
                foreach (var v in GeneratedContent.Voices)
                    if (v.VoiceKey == voiceKey) { chosen = v; break; }
            if (chosen == null)
                foreach (var v in GeneratedContent.Voices)
                    if (v.VoiceKey == "Arisu (Battle)" && v.Name == "Gachaget") { chosen = v; break; }

            if (OnSubtitle != null)
                OnSubtitle(voiceKey, chosen != null ? chosen.En : "「アリス、行きます！」");
            if (Muted || chosen == null) return;

            if (clips.TryGetValue(chosen.Url, out var cached))
            {
                VoiceSource.PlayOneShot(cached);
                return;
            }
            StartCoroutine(DownloadVoice(chosen));
        }

        IEnumerator DownloadVoice(VoiceLine line)
        {
            using (var req = UnityWebRequestMultimedia.GetAudioClip(line.Url, AudioType.OGGVORBIS))
            {
                req.timeout = 6;
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success)
                {
                    var clip = DownloadHandlerAudioClip.GetContent(req);
                    clips[line.Url] = clip;
                    VoiceSource.PlayOneShot(clip);
                }
                else if (clips.TryGetValue(GeneratedContent.BundledVoice, out var fallback))
                {
                    VoiceSource.PlayOneShot(fallback);
                }
                else Sfx("ui");
            }
        }

        public void Sfx(string kind)
        {
            if (Muted || SfxSource == null) return;
            float f = 520f, dur = 0.08f;
            switch (kind)
            {
                case "shoot": f = 240f; dur = 0.06f; break;
                case "rail": f = 880f; dur = 0.2f; break;
                case "laser": f = 120f; dur = 0.35f; break;
                case "boom": f = 95f; dur = 0.38f; break;
                case "hit": f = 1150f; dur = 0.05f; break;
                case "kill": f = 880f; dur = 0.18f; break;
                case "jump": f = 330f; dur = 0.1f; break;
                case "dash": f = 460f; dur = 0.12f; break;
                case "ui": f = 700f; dur = 0.06f; break;
                case "objective": f = 660f; dur = 0.2f; break;
            }
            var clip = AudioClip.Create("sfx_" + kind, Mathf.Max(64, (int)(44100 * dur)), 1, 44100, false);
            var samples = new float[clip.samples];
            for (int i = 0; i < samples.Length; i++)
            {
                float t = (float)i / clip.samples;
                float env = Mathf.Pow(1f - t, 2f);
                samples[i] = Mathf.Sin(2f * Mathf.PI * f * (1f - t * 0.45f) * ((float)i / 44100f)) * env * 0.22f;
            }
            clip.SetData(samples, 0);
            SfxSource.PlayOneShot(clip);
        }
    }
}

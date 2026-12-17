import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  Hand,
  Users,
  MessageSquare,
  HelpCircle,
  Radio,
  Square,
  Pause,
  Play,
  Send,
  CheckCircle2,
  ExternalLink,
  Copy,
  UploadCloud,
  VolumeX,
  Youtube,
  ArrowLeft,
  LogOut,
  PhoneOff,
} from "lucide-react";
import { toast } from "sonner";
import { Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  fetchWebinarTrackerConfig,
  initWebinarTrackers,
  trackWebinarEvent,
  type WebinarTrackerConfig,
} from "@/lib/webinar-analytics";
import { ShareRecordingDialog } from "./ShareRecordingDialog";

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

function toYoutubeEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    }
    const v = u.searchParams.get("v");
    if (v) return `https://www.youtube.com/embed/${v}`;
    if (u.pathname.includes("/live/")) {
      const id = u.pathname.split("/live/")[1]?.split("/")[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    return url;
  } catch {
    return null;
  }
}

function formatTimer(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export function LiveClassroomView({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, hasAnyRole, isAdmin } = useAuth();
  const isModerator = isAdmin || hasAnyRole(["webinar", "trainer"]);

  const [entered, setEntered] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [guestEmail, setGuestEmail] = React.useState("");
  const [registrationId, setRegistrationId] = React.useState<string | null>(null);
  const [participantId, setParticipantId] = React.useState<string | null>(null);
  const [joining, setJoining] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [endingClass, setEndingClass] = React.useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = React.useState(false);
  const hasLeftRef = React.useRef(false);

  // Local media states
  const [camOn, setCamOn] = React.useState(false);
  const [micOn, setMicOn] = React.useState(false);
  const [screenOn, setScreenOn] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<"webrtc" | "youtube">("webrtc");

  // Recording states
  const [isRecording, setIsRecording] = React.useState(false);
  const [isPaused, setIsPaused] = React.useState(false);
  const [recSeconds, setRecSeconds] = React.useState(0);
  const [uploadingRec, setUploadingRec] = React.useState(false);
  const [shareOpen, setShareOpen] = React.useState(false);

  // Chat / Q&A
  const [chatText, setChatText] = React.useState("");
  const [msgKind, setMsgKind] = React.useState<"chat" | "question">("chat");
  const [trackerCfg, setTrackerCfg] = React.useState<WebinarTrackerConfig | null>(null);

  // Refs for WebRTC & MediaRecorder
  const localVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = React.useRef<MediaStream | null>(null);
  const screenStreamRef = React.useRef<MediaStream | null>(null);
  const attendeeMicStreamRef = React.useRef<MediaStream | null>(null);
  const hostStreamRef = React.useRef<MediaStream | null>(null);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const recChunksRef = React.useRef<BlobPart[]>([]);
  const peersRef = React.useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPcRef = React.useRef<RTCPeerConnection | null>(null);
  const signalingChannelRef = React.useRef<ReturnType<typeof supabase.channel> | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const audioDestRef = React.useRef<MediaStreamAudioDestinationNode | null>(null);
  const peerIdRef = React.useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2),
  );

  const webinarQuery = useQuery({
    queryKey: ["classroom-webinar", slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("webinars")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    refetchInterval: 15_000,
  });

  const webinar = webinarQuery.data;

  // Load tracker config
  React.useEffect(() => {
    if (!webinar?.id) return;
    fetchWebinarTrackerConfig(webinar.id).then((cfg) => {
      setTrackerCfg(cfg);
      initWebinarTrackers(cfg);
    });
  }, [webinar?.id]);

  // Recording elapsed timer
  React.useEffect(() => {
    if (!isRecording || isPaused) return;
    const t = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [isRecording, isPaused]);

  // Restore saved registration & auto-enter for moderators
  React.useEffect(() => {
    if (!webinar || entered) return;
    if (isModerator && user) {
      setGuestName(user.email?.split("@")[0] || "Host Trainer");
      setGuestEmail(user.email || "");
      enterRoom({
        webinarId: webinar.id,
        name: webinar.host_name || user.email?.split("@")[0] || "Host Trainer",
        email: user.email || null,
        regId: null,
        asModerator: true,
      });
      return;
    }
    try {
      const saved = localStorage.getItem(`mma_webinar_reg_${slug}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.full_name) {
          setGuestName(parsed.full_name);
          setGuestEmail(parsed.email || "");
          setRegistrationId(parsed.registration_id || null);
          enterRoom({
            webinarId: webinar.id,
            name: parsed.full_name,
            email: parsed.email || null,
            regId: parsed.registration_id || null,
            asModerator: false,
          });
        }
      }
    } catch {
      // ignore storage failure
    }
  }, [webinar?.id, isModerator, user?.id]);

  const participantsQuery = useQuery({
    queryKey: ["room-participants", webinar?.id],
    enabled: Boolean(webinar?.id && entered),
    queryFn: async () => {
      const { data } = await supabase
        .from("webinar_room_participants")
        .select("*")
        .eq("webinar_id", webinar!.id)
        .is("left_at", null)
        .order("hand_raised", { ascending: false })
        .order("joined_at", { ascending: true });
      return data ?? [];
    },
  });

  const messagesQuery = useQuery({
    queryKey: ["room-messages", webinar?.id],
    enabled: Boolean(webinar?.id && entered),
    queryFn: async () => {
      const { data } = await supabase
        .from("webinar_room_messages")
        .select("*")
        .eq("webinar_id", webinar!.id)
        .order("created_at", { ascending: true })
        .limit(200);
      return data ?? [];
    },
  });

  const participants = participantsQuery.data ?? [];
  const messages = messagesQuery.data ?? [];
  const myParticipant = participants.find((p: any) => p.id === participantId) ?? null;

  // Realtime subscriptions for participants & messages
  React.useEffect(() => {
    if (!webinar?.id || !entered) return;

    const ch = supabase
      .channel(`room-db-${webinar.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "webinar_room_participants",
          filter: `webinar_id=eq.${webinar.id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["room-participants", webinar.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "webinar_room_messages",
          filter: `webinar_id=eq.${webinar.id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["room-messages", webinar.id] });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "webinars",
          filter: `id=eq.${webinar.id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [webinar?.id, entered, qc]);

  // Strictly enforce attendee mic_allowed & is_muted from Host moderation
  React.useEffect(() => {
    if (isModerator || !myParticipant) return;

    if (!myParticipant.mic_allowed) {
      if (attendeeMicStreamRef.current) {
        attendeeMicStreamRef.current.getTracks().forEach((t) => t.stop());
        attendeeMicStreamRef.current = null;
        setMicOn(false);
        toast.info("Host muted and locked your microphone.");
      }
      return;
    }

    if (myParticipant.mic_allowed && !myParticipant.is_muted) {
      // Acquire mic if granted by host and unmuted
      if (!attendeeMicStreamRef.current) {
        navigator.mediaDevices
          .getUserMedia({ audio: true })
          .then((stream) => {
            attendeeMicStreamRef.current = stream;
            setMicOn(true);
            toast.success("Your microphone is live!");
            const pc = viewerPcRef.current;
            if (pc) {
              stream.getAudioTracks().forEach((track) => {
                pc.addTrack(track, stream);
              });
              pc.createOffer()
                .then((offer) => pc.setLocalDescription(offer).then(() => offer))
                .then((offer) => {
                  signalingChannelRef.current?.send({
                    type: "broadcast",
                    event: "webrtc:viewer-offer",
                    payload: { fromPeerId: peerIdRef.current, sdp: offer },
                  });
                })
                .catch(() => {});
            }
          })
          .catch(() => toast.error("Could not access microphone"));
      } else {
        attendeeMicStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = true));
        setMicOn(true);
      }
    } else if (myParticipant.is_muted && attendeeMicStreamRef.current) {
      attendeeMicStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
      setMicOn(false);
    }
  }, [myParticipant?.mic_allowed, myParticipant?.is_muted, isModerator]);

  // WebRTC Signaling over Supabase Realtime Broadcast
  React.useEffect(() => {
    if (!webinar?.id || !entered) return;

    const chan = supabase.channel(`webinar-webrtc:${webinar.id}`, {
      config: { broadcast: { self: false } },
    });
    signalingChannelRef.current = chan;

    const createHostPeer = async (targetPeerId: string) => {
      const existing = peersRef.current.get(targetPeerId);
      if (existing) existing.close();

      const pc = new RTCPeerConnection(ICE_CONFIG);
      peersRef.current.set(targetPeerId, pc);

      if (hostStreamRef.current) {
        hostStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, hostStreamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          chan.send({
            type: "broadcast",
            event: "webrtc:ice",
            payload: { targetPeerId, fromPeerId: peerIdRef.current, candidate: ev.candidate },
          });
        }
      };

      pc.ontrack = (ev) => {
        // Remote unmuted attendee audio -> play on host & pipe into recording mixer
        const stream = ev.streams[0];
        if (!stream) return;
        const audioEl = new Audio();
        audioEl.srcObject = stream;
        audioEl.play().catch(() => {});
        if (audioCtxRef.current && audioDestRef.current) {
          try {
            const src = audioCtxRef.current.createMediaStreamSource(stream);
            src.connect(audioDestRef.current);
          } catch {
            // ignore
          }
        }
      };

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
      });
      await pc.setLocalDescription(offer);
      chan.send({
        type: "broadcast",
        event: "webrtc:offer",
        payload: { targetPeerId, sdp: offer },
      });
    };

    if (isModerator) {
      chan.on("broadcast", { event: "webrtc:join-request" }, async ({ payload }) => {
        if (payload?.peerId) {
          await createHostPeer(payload.peerId);
        }
      });

      chan.on("broadcast", { event: "webrtc:answer" }, async ({ payload }) => {
        const pc = peersRef.current.get(payload?.fromPeerId);
        if (pc && payload?.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp)).catch(() => {});
        }
      });

      chan.on("broadcast", { event: "webrtc:viewer-offer" }, async ({ payload }) => {
        const pc = peersRef.current.get(payload?.fromPeerId);
        if (pc && payload?.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          chan.send({
            type: "broadcast",
            event: "webrtc:viewer-answer",
            payload: { targetPeerId: payload.fromPeerId, sdp: ans },
          });
        }
      });

      chan.on("broadcast", { event: "webrtc:ice" }, async ({ payload }) => {
        if (payload?.targetPeerId !== peerIdRef.current) return;
        const pc = peersRef.current.get(payload?.fromPeerId);
        if (pc && payload?.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        }
      });
    } else {
      const pc = new RTCPeerConnection(ICE_CONFIG);
      viewerPcRef.current = pc;

      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) {
          remoteVideoRef.current.srcObject = ev.streams[0];
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          chan.send({
            type: "broadcast",
            event: "webrtc:ice",
            payload: {
              targetPeerId: "host",
              fromPeerId: peerIdRef.current,
              candidate: ev.candidate,
            },
          });
        }
      };

      chan.on("broadcast", { event: "webrtc:offer" }, async ({ payload }) => {
        if (payload?.targetPeerId !== peerIdRef.current || !payload?.sdp) return;
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        chan.send({
          type: "broadcast",
          event: "webrtc:answer",
          payload: { fromPeerId: peerIdRef.current, sdp: answer },
        });
      });

      chan.on("broadcast", { event: "webrtc:viewer-answer" }, async ({ payload }) => {
        if (payload?.targetPeerId === peerIdRef.current && payload?.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp)).catch(() => {});
        }
      });

      chan.on("broadcast", { event: "webrtc:ice" }, async ({ payload }) => {
        if (payload?.targetPeerId !== peerIdRef.current) return;
        if (payload?.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        }
      });

      chan.on("broadcast", { event: "room:ended" }, () => {
        attendeeMicStreamRef.current?.getTracks().forEach((t) => t.stop());
        attendeeMicStreamRef.current = null;
        setMicOn(false);
        qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
        toast.info("The host has ended this live session.");
      });
    }

    chan.subscribe((status) => {
      if (status === "SUBSCRIBED" && !isModerator) {
        chan.send({
          type: "broadcast",
          event: "webrtc:join-request",
          payload: { peerId: peerIdRef.current },
        });
      }
    });

    return () => {
      peersRef.current.forEach((p) => p.close());
      peersRef.current.clear();
      viewerPcRef.current?.close();
      viewerPcRef.current = null;
      supabase.removeChannel(chan);
      signalingChannelRef.current = null;
    };
  }, [webinar?.id, entered, isModerator]);

  const navigateBackToWebinars = React.useCallback(() => {
    const host = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
    const isWebinarSubdomain = host === "webinar.makemeartist.com" || host.startsWith("webinar.");
    if (isWebinarSubdomain) {
      navigate({ to: "/" });
    } else if (isModerator) {
      navigate({ to: "/app/webinars" });
    } else {
      navigate({ to: "/webinar/$slug", params: { slug } });
    }
  }, [isModerator, navigate, slug]);

  const stopLocalMediaStreams = React.useCallback(async (opts?: { discardRecording?: boolean }) => {
    if (opts?.discardRecording) {
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== "inactive") {
        try {
          mr.onstop = null;
          mr.stop();
        } catch {
          // ignore stop error
        }
        mr.stream.getTracks().forEach((t) => t.stop());
      }
      mediaRecorderRef.current = null;
      recChunksRef.current = [];
      setIsRecording(false);
      setIsPaused(false);
    }

    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    attendeeMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    attendeeMicStreamRef.current = null;
    hostStreamRef.current?.getTracks().forEach((t) => t.stop());
    hostStreamRef.current = null;

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;

    setCamOn(false);
    setMicOn(false);
    setScreenOn(false);

    if (audioCtxRef.current) {
      await audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      audioDestRef.current = null;
    }
  }, []);

  const disconnectRoomSession = React.useCallback(async () => {
    peersRef.current.forEach((p) => p.close());
    peersRef.current.clear();
    viewerPcRef.current?.close();
    viewerPcRef.current = null;

    if (signalingChannelRef.current) {
      supabase.removeChannel(signalingChannelRef.current);
      signalingChannelRef.current = null;
    }

    if (participantId && !hasLeftRef.current) {
      hasLeftRef.current = true;
      await supabase
        .from("webinar_room_participants")
        .update({
          left_at: new Date().toISOString(),
          mic_allowed: false,
          is_muted: true,
          hand_raised: false,
        })
        .eq("id", participantId);
    }
  }, [participantId]);

  // Cleanup on unmount
  React.useEffect(() => {
    return () => {
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== "inactive") {
        try {
          mr.onstop = null;
          mr.stop();
        } catch {
          // ignore
        }
        mr.stream.getTracks().forEach((t) => t.stop());
      }
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      attendeeMicStreamRef.current?.getTracks().forEach((t) => t.stop());
      hostStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      if (participantId && !hasLeftRef.current) {
        hasLeftRef.current = true;
        supabase
          .from("webinar_room_participants")
          .update({ left_at: new Date().toISOString() })
          .eq("id", participantId)
          .then(() => {});
      }
    };
  }, [participantId]);

  async function enterRoom(opts: {
    webinarId: string;
    name: string;
    email: string | null;
    regId: string | null;
    asModerator: boolean;
  }) {
    setJoining(true);
    try {
      let resolvedRegId = opts.regId;
      if (!opts.asModerator) {
        const res = await fetch("/api/public/webinar-attend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            webinar_id: opts.webinarId,
            registration_id: opts.regId ?? undefined,
            email: opts.email ?? undefined,
            full_name: opts.name,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (json.registration_id) {
          resolvedRegId = json.registration_id;
          setRegistrationId(json.registration_id);
        }
      }

      const { data: part, error } = await supabase
        .from("webinar_room_participants")
        .insert({
          webinar_id: opts.webinarId,
          registration_id: resolvedRegId,
          user_id: user?.id ?? null,
          display_name: opts.name,
          email: opts.email,
          role: opts.asModerator ? "host" : "attendee",
          mic_allowed: opts.asModerator,
          is_muted: !opts.asModerator,
        })
        .select("*")
        .single();

      if (error) throw error;
      hasLeftRef.current = false;
      setParticipantId(part.id);
      setEntered(true);

      trackWebinarEvent(trackerCfg, "webinar_joined", {
        webinar_id: opts.webinarId,
        role: opts.asModerator ? "host" : "attendee",
      });
      fetch("/api/public/webinar-tracker-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webinar_id: opts.webinarId, event: "webinar_joined" }),
      }).catch(() => {});
    } catch (e: any) {
      toast.error(e?.message ?? "Could not join classroom");
    } finally {
      setJoining(false);
    }
  }

  // Host: sync active stream to local video + all peer connections
  const syncHostBroadcastStream = React.useCallback(async () => {
    const cam = cameraStreamRef.current;
    const scr = screenStreamRef.current;
    const activeVideoTrack = scr?.getVideoTracks()[0] ?? cam?.getVideoTracks()[0] ?? null;
    const activeAudioTrack = cam?.getAudioTracks()[0] ?? null;

    const combined = new MediaStream();
    if (activeVideoTrack) combined.addTrack(activeVideoTrack);
    if (activeAudioTrack) combined.addTrack(activeAudioTrack);
    hostStreamRef.current = combined;

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = combined;
    }

    // Renegotiate or replace tracks for connected viewers
    for (const [targetPeerId, pc] of peersRef.current.entries()) {
      const senders = pc.getSenders();
      const vSender = senders.find((s) => s.track?.kind === "video");
      const aSender = senders.find((s) => s.track?.kind === "audio");

      if (activeVideoTrack) {
        if (vSender) await vSender.replaceTrack(activeVideoTrack);
        else pc.addTrack(activeVideoTrack, combined);
      }
      if (activeAudioTrack) {
        if (aSender) await aSender.replaceTrack(activeAudioTrack);
        else pc.addTrack(activeAudioTrack, combined);
      }

      if (!vSender || !aSender) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        signalingChannelRef.current?.send({
          type: "broadcast",
          event: "webrtc:offer",
          payload: { targetPeerId, sdp: offer },
        });
      }
    }
  }, []);

  const toggleHostCameraAndMic = async (wantCam: boolean, wantMic: boolean) => {
    if (!wantCam && !wantMic) {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setCamOn(false);
      setMicOn(false);
      await syncHostBroadcastStream();
      return;
    }

    try {
      if (!cameraStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: wantCam || true,
          audio: true,
        });
        cameraStreamRef.current = stream;
      }
      cameraStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = wantCam));
      cameraStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = wantMic));
      setCamOn(wantCam);
      setMicOn(wantMic);
      await syncHostBroadcastStream();
    } catch {
      toast.error("Camera/Microphone permission denied");
    }
  };

  const toggleScreenShare = async () => {
    if (screenOn) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenOn(false);
      await syncHostBroadcastStream();
      return;
    }
    try {
      const scr = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = scr;
      setScreenOn(true);
      scr.getVideoTracks()[0].onended = () => {
        screenStreamRef.current = null;
        setScreenOn(false);
        syncHostBroadcastStream();
      };
      await syncHostBroadcastStream();
    } catch {
      toast.error("Screen share cancelled");
    }
  };

  const startRecording = async () => {
    if (!webinar) return;
    if (!hostStreamRef.current || hostStreamRef.current.getTracks().length === 0) {
      await toggleHostCameraAndMic(true, true);
    }
    const streamToRecord = new MediaStream();
    hostStreamRef.current?.getVideoTracks().forEach((t) => streamToRecord.addTrack(t));

    // Audio mixer combines host mic + any unmuted student speakers
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = audioCtxRef.current || new AudioCtx();
    audioCtxRef.current = ctx;
    const dest = audioDestRef.current || ctx.createMediaStreamDestination();
    audioDestRef.current = dest;

    if (hostStreamRef.current?.getAudioTracks().length) {
      const hostAudioSrc = ctx.createMediaStreamSource(
        new MediaStream(hostStreamRef.current.getAudioTracks()),
      );
      hostAudioSrc.connect(dest);
    }
    dest.stream.getAudioTracks().forEach((t) => streamToRecord.addTrack(t));

    if (streamToRecord.getTracks().length === 0) {
      toast.error("Enable Microphone or Camera/Screen before recording");
      return;
    }

    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : "video/webm";
    const mr = new MediaRecorder(streamToRecord, { mimeType });
    recChunksRef.current = [];
    mr.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recChunksRef.current.push(e.data);
    };
    mr.start(2000);
    mediaRecorderRef.current = mr;
    setRecSeconds(0);
    setIsPaused(false);
    setIsRecording(true);

    await supabase
      .from("webinars")
      .update({ status: "live", recording_status: "recording" })
      .eq("id", webinar.id);
    qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
    toast.success("REC Auto-ON started!");
  };

  const startClassGoLive = async () => {
    if (!webinar) return;
    await toggleHostCameraAndMic(true, true);
    if (webinar.auto_record) {
      await startRecording();
    } else {
      await supabase.from("webinars").update({ status: "live" }).eq("id", webinar.id);
      qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
      toast.success("Live class started!");
    }
  };

  const stopAndUploadRecording = async () => {
    if (!webinar) return;
    const mr = mediaRecorderRef.current;
    if (!mr || mr.state === "inactive") {
      await supabase.from("webinars").update({ status: "completed" }).eq("id", webinar.id);
      qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
      return;
    }

    setUploadingRec(true);
    const blob = await new Promise<Blob>((resolve) => {
      mr.onstop = () => {
        resolve(new Blob(recChunksRef.current, { type: mr.mimeType || "video/webm" }));
      };
      mr.stop();
    });

    setIsRecording(false);
    setIsPaused(false);
    await supabase
      .from("webinars")
      .update({ recording_status: "uploading" })
      .eq("id", webinar.id);

    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const fd = new FormData();
      fd.append("file", blob, `mma-${webinar.slug}.webm`);

      const resp = await fetch(`/api/webinars/${webinar.id}/upload-recording`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Google Drive upload failed");

      toast.success(
        json.auto_shared
          ? "Recording uploaded to Google Drive & Auto-Shared to students!"
          : "Recording uploaded to Google Drive! Ready to share.",
      );
      qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
      setShareOpen(true);
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed — check Google Drive connection in Integrations");
    } finally {
      setUploadingRec(false);
    }
  };

  const handleLeaveClassroom = async () => {
    if (leaving || endingClass) return;
    setLeaving(true);
    try {
      await stopLocalMediaStreams({ discardRecording: true });
      await disconnectRoomSession();
      setEntered(false);
      toast.info("Left the classroom");
      navigateBackToWebinars();
    } finally {
      setLeaving(false);
    }
  };

  const handleEndClass = async () => {
    if (!webinar || !isModerator || endingClass) return;
    setEndingClass(true);
    setConfirmEndOpen(false);
    try {
      const mr = mediaRecorderRef.current;
      let recordedBlob: Blob | null = null;
      if (mr && mr.state !== "inactive") {
        recordedBlob = await new Promise<Blob>((resolve) => {
          mr.onstop = () => {
            resolve(new Blob(recChunksRef.current, { type: mr.mimeType || "video/webm" }));
          };
          mr.stop();
        });
        mr.stream.getTracks().forEach((t) => t.stop());
        mediaRecorderRef.current = null;
        setIsRecording(false);
        setIsPaused(false);
      }

      await stopLocalMediaStreams({ discardRecording: false });

      if (recordedBlob && recordedBlob.size > 0) {
        setUploadingRec(true);
        await supabase
          .from("webinars")
          .update({ status: "completed", recording_status: "uploading" })
          .eq("id", webinar.id);
        try {
          const { data: sess } = await supabase.auth.getSession();
          const token = sess.session?.access_token;
          const fd = new FormData();
          fd.append("file", recordedBlob, `mma-${webinar.slug}.webm`);

          const resp = await fetch(`/api/webinars/${webinar.id}/upload-recording`, {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: fd,
          });
          const json = await resp.json().catch(() => ({}));
          if (!resp.ok) throw new Error(json?.error ?? "Google Drive upload failed");

          toast.success(
            json.auto_shared
              ? "Class ended, recording uploaded & auto-shared to students!"
              : "Class ended & recording uploaded to Google Drive!",
          );
        } catch (err: any) {
          await supabase
            .from("webinars")
            .update({ recording_status: "failed" })
            .eq("id", webinar.id);
          toast.warning(
            `Class ended, but Drive upload failed: ${err?.message ?? "check Google Drive connection"}`,
          );
        } finally {
          setUploadingRec(false);
        }
      } else {
        const { error: endErr } = await supabase
          .from("webinars")
          .update({ status: "completed" })
          .eq("id", webinar.id);
        if (endErr) throw endErr;
        toast.success("Live class marked as completed");
      }

      await signalingChannelRef.current?.send({
        type: "broadcast",
        event: "room:ended",
        payload: { webinarId: webinar.id },
      });
      await disconnectRoomSession();
      setEntered(false);
      qc.invalidateQueries({ queryKey: ["webinars"] });
      qc.invalidateQueries({ queryKey: ["classroom-webinar", slug] });
      navigateBackToWebinars();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not end class");
    } finally {
      setEndingClass(false);
    }
  };

  // Host attendee mic moderation
  const moderateParticipant = async (
    targetId: string,
    patch: { mic_allowed?: boolean; is_muted?: boolean; hand_raised?: boolean },
  ) => {
    const { error } = await supabase
      .from("webinar_room_participants")
      .update(patch)
      .eq("id", targetId);
    if (error) toast.error("Moderation update failed");
    else qc.invalidateQueries({ queryKey: ["room-participants", webinar?.id] });
  };

  const muteAllAttendees = async () => {
    if (!webinar) return;
    await supabase
      .from("webinar_room_participants")
      .update({ mic_allowed: false, is_muted: true })
      .eq("webinar_id", webinar.id)
      .eq("role", "attendee");
    toast.success("All attendees muted & locked");
  };

  const toggleHandRaise = async () => {
    if (!myParticipant || !webinar) return;
    const next = !myParticipant.hand_raised;
    await supabase
      .from("webinar_room_participants")
      .update({ hand_raised: next })
      .eq("id", myParticipant.id);
    if (next) {
      trackWebinarEvent(trackerCfg, "webinar_hand_raised", { webinar_id: webinar.id });
    }
  };

  const toggleAttendeeSelfMute = async () => {
    if (!myParticipant || !myParticipant.mic_allowed) return;
    const nextMuted = !myParticipant.is_muted;
    await supabase
      .from("webinar_room_participants")
      .update({ is_muted: nextMuted })
      .eq("id", myParticipant.id);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webinar || !chatText.trim()) return;
    const body = chatText.trim();
    setChatText("");
    const { error } = await supabase.from("webinar_room_messages").insert({
      webinar_id: webinar.id,
      sender_name: myParticipant?.display_name || guestName || "Guest",
      sender_role: isModerator ? "host" : "attendee",
      kind: msgKind,
      body,
    });
    if (error) toast.error("Message could not be sent");
  };

  const markAnswered = async (msgId: string) => {
    await supabase
      .from("webinar_room_messages")
      .update({ is_answered: true })
      .eq("id", msgId);
  };

  if (webinarQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Loading Live Classroom…
      </div>
    );
  }
  if (!webinar) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Card className="p-8 text-center">
          <h1 className="font-display text-2xl">Classroom Not Found</h1>
        </Card>
      </div>
    );
  }

  const ytEmbed = toYoutubeEmbed(webinar.youtube_url);
  const raisedHandsCount = participants.filter((p: any) => p.hand_raised).length;

  // Attendee Lobby Gate
  if (!entered) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="glass-strong w-full max-w-md p-7 space-y-4">
          <Badge variant="outline" className="border-gold/40 text-gold">
            MMA Live Classroom
          </Badge>
          <h1 className="font-display text-2xl">{webinar.title}</h1>
          <p className="text-xs text-muted-foreground">
            Enter your name & email to enter the live classroom. Attendees enter with microphone muted until permitted by the host.
          </p>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              enterRoom({
                webinarId: webinar.id,
                name: guestName.trim(),
                email: guestEmail.trim() || null,
                regId: registrationId,
                asModerator: false,
              });
            }}
          >
            <Input
              required
              placeholder="Your Full Name *"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
            />
            <Input
              required
              type="email"
              placeholder="Registered Email *"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
            />
            <Button
              type="submit"
              disabled={joining}
              className="w-full bg-gradient-gold text-background shadow-gold"
            >
              {joining ? "Joining Classroom…" : "Enter Live Classroom →"}
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 bg-card/60 px-5 py-3">
        <div className="flex items-center gap-3">
          <Link to="/webinar/$slug" params={{ slug }} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-semibold leading-none">{webinar.title}</h1>
              <Badge
                variant="outline"
                className={
                  webinar.status === "live"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                    : "capitalize"
                }
              >
                <Radio className="mr-1 h-3 w-3" /> {webinar.status}
              </Badge>
              {isRecording && (
                <Badge className="bg-rose-600/20 text-rose-300 border-rose-500/40 animate-pulse">
                  REC Auto-ON · {formatTimer(recSeconds)}
                </Badge>
              )}
              {uploadingRec && (
                <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40">
                  <UploadCloud className="mr-1 h-3 w-3 animate-bounce" /> Uploading to Google Drive…
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Host: {webinar.host_name || "Make Me Artist"} · {participants.length} in room
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ytEmbed && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setViewMode(viewMode === "webrtc" ? "youtube" : "webrtc")}
            >
              <Youtube className="mr-1.5 h-3.5 w-3.5 text-rose-500" />
              {viewMode === "webrtc" ? "YouTube Live View" : "Native Stage View"}
            </Button>
          )}
          {webinar.recording_url && (
            <>
              <a href={webinar.recording_url} target="_blank" rel="noreferrer">
                <Button size="sm" variant="outline">
                  <ExternalLink className="mr-1 h-3.5 w-3.5" /> Recording Link
                </Button>
              </a>
              {isModerator && (
                <Button
                  size="sm"
                  className="bg-gradient-gold text-background"
                  onClick={() => setShareOpen(true)}
                >
                  <Send className="mr-1 h-3.5 w-3.5" /> Share to Students
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Main Split Stage + Sidebar */}
      <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[1fr_360px]">
        {/* Stage Area */}
        <div className="flex flex-col gap-3">
          <Card className="glass relative flex flex-1 min-h-[380px] items-center justify-center overflow-hidden bg-black/70">
            {viewMode === "youtube" && ytEmbed ? (
              <iframe
                src={ytEmbed}
                className="h-full w-full min-h-[420px]"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                title="YouTube Live"
              />
            ) : isModerator ? (
              <>
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full max-h-[68vh] object-contain"
                />
                {!camOn && !screenOn && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-6">
                    <Video className="h-10 w-10 text-gold/70" />
                    <div className="font-display text-lg">Ready to Start Your Live Class</div>
                    <p className="max-w-md text-xs text-muted-foreground">
                      Click <strong className="text-foreground">Start Class (REC Auto-ON)</strong> below to turn on camera & microphone and automatically record to Google Drive.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="h-full w-full max-h-[68vh] object-contain"
                />
                {webinar.status === "completed" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/85 p-6 text-center">
                    <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                    <h2 className="font-display text-2xl">Session Completed</h2>
                    <p className="max-w-sm text-xs text-muted-foreground">
                      This live session has been ended by the host.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {webinar.recording_url && (
                        <a href={webinar.recording_url} target="_blank" rel="noreferrer">
                          <Button className="bg-gradient-gold text-background shadow-gold">
                            <ExternalLink className="mr-1.5 h-4 w-4" /> Watch Class Recording
                          </Button>
                        </a>
                      )}
                      <Button variant="outline" onClick={handleLeaveClassroom} disabled={leaving}>
                        <LogOut className="mr-1.5 h-4 w-4" /> Leave
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>

          {/* Controls Bar */}
          <Card className="glass flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            {isModerator ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={micOn ? "default" : "outline"}
                    onClick={() => toggleHostCameraAndMic(camOn, !micOn)}
                  >
                    {micOn ? <Mic className="mr-1.5 h-4 w-4" /> : <MicOff className="mr-1.5 h-4 w-4" />}
                    {micOn ? "Mic ON" : "Mic OFF"}
                  </Button>
                  <Button
                    size="sm"
                    variant={camOn ? "default" : "outline"}
                    onClick={() => toggleHostCameraAndMic(!camOn, micOn)}
                  >
                    {camOn ? <Video className="mr-1.5 h-4 w-4" /> : <VideoOff className="mr-1.5 h-4 w-4" />}
                    {camOn ? "Cam ON" : "Cam OFF"}
                  </Button>
                  <Button
                    size="sm"
                    variant={screenOn ? "default" : "outline"}
                    onClick={toggleScreenShare}
                  >
                    {screenOn ? (
                      <MonitorOff className="mr-1.5 h-4 w-4" />
                    ) : (
                      <MonitorUp className="mr-1.5 h-4 w-4" />
                    )}
                    {screenOn ? "Stop Share" : "Screen Share"}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {webinar.status !== "live" && (
                    <Button
                      size="sm"
                      className="bg-gradient-gold text-background shadow-gold"
                      onClick={startClassGoLive}
                    >
                      <Radio className="mr-1.5 h-4 w-4" />
                      {webinar.auto_record ? "Start Class (REC Auto-ON)" : "Go Live"}
                    </Button>
                  )}

                  {!isRecording && webinar.status === "live" && (
                    <Button size="sm" variant="outline" onClick={startRecording}>
                      <Radio className="mr-1.5 h-3.5 w-3.5 text-rose-400" /> Start REC
                    </Button>
                  )}

                  {isRecording && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!mediaRecorderRef.current) return;
                          if (isPaused) {
                            mediaRecorderRef.current.resume();
                            setIsPaused(false);
                          } else {
                            mediaRecorderRef.current.pause();
                            setIsPaused(true);
                          }
                        }}
                      >
                        {isPaused ? <Play className="mr-1 h-3.5 w-3.5" /> : <Pause className="mr-1 h-3.5 w-3.5" />}
                        {isPaused ? "Resume REC" : "Pause REC"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={uploadingRec || endingClass}
                        onClick={stopAndUploadRecording}
                      >
                        <Square className="mr-1.5 h-3.5 w-3.5 text-rose-400" /> Stop & Upload REC
                      </Button>
                    </>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={leaving || endingClass}
                    onClick={handleLeaveClassroom}
                  >
                    <LogOut className="mr-1.5 h-4 w-4" /> {leaving ? "Leaving…" : "Leave"}
                  </Button>

                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={endingClass || uploadingRec || webinar.status === "completed"}
                    onClick={() => setConfirmEndOpen(true)}
                  >
                    <PhoneOff className="mr-1.5 h-4 w-4" />
                    {endingClass
                      ? "Ending…"
                      : webinar.status === "completed"
                        ? "Class Ended"
                        : "End Class"}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs">
                  {myParticipant?.mic_allowed ? (
                    <Button
                      size="sm"
                      className={!myParticipant.is_muted ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                      variant={myParticipant.is_muted ? "outline" : "default"}
                      onClick={toggleAttendeeSelfMute}
                    >
                      {!myParticipant.is_muted ? (
                        <><Mic className="mr-1.5 h-4 w-4" /> Mic Live (Click to Mute)</>
                      ) : (
                        <><MicOff className="mr-1.5 h-4 w-4" /> Host Allowed Mic — Click to Unmute</>
                      )}
                    </Button>
                  ) : (
                    <Badge variant="outline" className="py-1.5 px-3 text-muted-foreground">
                      <MicOff className="mr-1.5 h-3.5 w-3.5" /> Mic Controlled by Host
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {webinar.allow_attendee_hand_raise && (
                    <Button
                      size="sm"
                      variant={myParticipant?.hand_raised ? "default" : "outline"}
                      className={myParticipant?.hand_raised ? "bg-gradient-gold text-background" : ""}
                      onClick={toggleHandRaise}
                    >
                      <Hand className="mr-1.5 h-4 w-4" />
                      {myParticipant?.hand_raised ? "Hand Raised (Cancel)" : "Raise Hand to Speak"}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={leaving}
                    onClick={handleLeaveClassroom}
                  >
                    <LogOut className="mr-1.5 h-4 w-4" /> {leaving ? "Leaving…" : "Leave"}
                  </Button>
                </div>
              </>
            )}
          </Card>

          {/* Post-Class Drive Recording Banner */}
          {webinar.recording_url && (
            <Card className="glass border-emerald-500/30 bg-emerald-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-semibold text-emerald-300">
                  Google Drive Recording Ready
                </div>
                <div className="text-muted-foreground truncate max-w-lg">
                  {webinar.recording_url}
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(webinar.recording_url!);
                    toast.success("Recording link copied");
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copy Link
                </Button>
                {isModerator && (
                  <Button
                    size="sm"
                    className="bg-gradient-gold text-background"
                    onClick={() => setShareOpen(true)}
                  >
                    <Send className="mr-1 h-3.5 w-3.5" /> Share to Students
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>

        {/* Right Sidebar: Chat / Q&A / Participants & Hand-Raise Queue */}
        <Card className="glass flex flex-col overflow-hidden max-h-[82vh]">
          <Tabs defaultValue="chat" className="flex flex-1 flex-col overflow-hidden">
            <TabsList className="grid w-full grid-cols-3 rounded-none border-b border-border/50">
              <TabsTrigger value="chat" className="text-xs">
                <MessageSquare className="mr-1 h-3.5 w-3.5" /> Chat
              </TabsTrigger>
              <TabsTrigger value="qa" className="text-xs">
                <HelpCircle className="mr-1 h-3.5 w-3.5" /> Q&A
              </TabsTrigger>
              <TabsTrigger value="people" className="text-xs">
                <Users className="mr-1 h-3.5 w-3.5" /> {participants.length}
                {raisedHandsCount > 0 && (
                  <span className="ml-1 rounded-full bg-gold px-1.5 text-[10px] text-background font-bold">
                    {raisedHandsCount}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="chat" className="flex flex-1 flex-col overflow-hidden m-0 p-3">
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {messages
                  .filter((m: any) => m.kind === "chat")
                  .map((m: any) => (
                    <div key={m.id} className="rounded-lg bg-background/50 p-2.5 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span>{m.sender_name}</span>
                        {m.sender_role === "host" && (
                          <Badge className="bg-gold/20 text-gold text-[9px]">Host</Badge>
                        )}
                      </div>
                      <div className="mt-1 text-muted-foreground">{m.body}</div>
                    </div>
                  ))}
              </div>
              <form onSubmit={sendMessage} className="mt-2 flex gap-1.5 pt-2 border-t border-border/40">
                <Input
                  value={chatText}
                  onChange={(e) => {
                    setMsgKind("chat");
                    setChatText(e.target.value);
                  }}
                  placeholder="Type a message…"
                  className="text-xs"
                />
                <Button size="sm" type="submit">
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="qa" className="flex flex-1 flex-col overflow-hidden m-0 p-3">
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {messages
                  .filter((m: any) => m.kind === "question")
                  .map((m: any) => (
                    <div key={m.id} className="rounded-lg border border-border/50 bg-background/50 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{m.sender_name}</span>
                        {m.is_answered ? (
                          <Badge className="bg-emerald-500/15 text-emerald-400 text-[9px]">Answered</Badge>
                        ) : (
                          isModerator && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-5 px-1.5 text-[10px]"
                              onClick={() => markAnswered(m.id)}
                            >
                              Mark Answered
                            </Button>
                          )
                        )}
                      </div>
                      <div className="mt-1 text-muted-foreground">{m.body}</div>
                    </div>
                  ))}
              </div>
              <form onSubmit={sendMessage} className="mt-2 flex gap-1.5 pt-2 border-t border-border/40">
                <Input
                  value={chatText}
                  onChange={(e) => {
                    setMsgKind("question");
                    setChatText(e.target.value);
                  }}
                  placeholder="Ask a question…"
                  className="text-xs"
                />
                <Button size="sm" type="submit">
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="people" className="flex flex-1 flex-col overflow-hidden m-0 p-3 space-y-2">
              {isModerator && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full text-xs"
                  onClick={muteAllAttendees}
                >
                  <VolumeX className="mr-1.5 h-3.5 w-3.5" /> Mute All Attendees
                </Button>
              )}
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {participants.map((p: any) => (
                  <div
                    key={p.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      p.hand_raised
                        ? "border-gold/50 bg-gold/10"
                        : "border-border/50 bg-background/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium flex items-center gap-1.5">
                          {p.display_name}
                          {p.role === "host" && (
                            <Badge className="bg-gold/20 text-gold text-[9px]">Host</Badge>
                          )}
                          {p.hand_raised && <Hand className="h-3.5 w-3.5 text-gold animate-bounce" />}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {p.mic_allowed ? (p.is_muted ? "Mic allowed (muted)" : "Speaking live") : "Muted"}
                        </div>
                      </div>

                      {isModerator && p.role !== "host" && (
                        <div className="flex flex-wrap gap-1 shrink-0">
                          {!p.mic_allowed ? (
                            <Button
                              size="sm"
                              className="h-6 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700"
                              onClick={() =>
                                moderateParticipant(p.id, {
                                  mic_allowed: true,
                                  is_muted: false,
                                  hand_raised: false,
                                })
                              }
                            >
                              Allow Mic
                            </Button>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[10px]"
                                onClick={() =>
                                  moderateParticipant(p.id, { is_muted: !p.is_muted })
                                }
                              >
                                {p.is_muted ? "Unmute" : "Mute"}
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-6 px-2 text-[10px]"
                                onClick={() =>
                                  moderateParticipant(p.id, {
                                    mic_allowed: false,
                                    is_muted: true,
                                    hand_raised: false,
                                  })
                                }
                              >
                                Revoke
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        </Card>
      </div>

      {isModerator && (
        <>
          <ShareRecordingDialog
            webinar={webinar}
            open={shareOpen}
            onOpenChange={setShareOpen}
          />
          <AlertDialog open={confirmEndOpen} onOpenChange={setConfirmEndOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {isRecording ? "End Live Class & Upload Recording?" : "End Live Class?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {isRecording
                    ? "This will stop recording, turn off your camera/mic/screen streams, upload the recording to Google Drive, mark this webinar as completed, and return you to Webinars."
                    : "This will mark this webinar session as completed for all participants, stop your media streams, and return you to Webinars."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={endingClass}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={endingClass}
                  onClick={handleEndClass}
                >
                  {endingClass ? "Ending Class…" : "End Class"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}

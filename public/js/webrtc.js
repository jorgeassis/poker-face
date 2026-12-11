// Ligação WebRTC peer-to-peer entre os dois telemóveis, usando o socket.io
// apenas como canal de sinalização (offer/answer/ICE candidates).

const PeerLink = (() => {
  const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

  class PeerLink {
    constructor(socket, { isCaller, localStream, onRemoteStream }) {
      this.socket = socket;
      this.isCaller = isCaller;
      this.onRemoteStream = onRemoteStream;
      this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

      localStream.getTracks().forEach((track) => this.pc.addTrack(track, localStream));

      this.pc.onicecandidate = (e) => {
        if (e.candidate) this.socket.emit('signal', { data: { type: 'candidate', candidate: e.candidate } });
      };

      this.pc.ontrack = (e) => {
        this.onRemoteStream && this.onRemoteStream(e.streams[0]);
      };

      this.socket.on('signal', ({ data }) => this.handleSignal(data));
    }

    async start() {
      if (this.isCaller) {
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        this.socket.emit('signal', { data: { type: 'offer', sdp: offer } });
      }
    }

    async handleSignal(data) {
      if (!data) return;
      try {
        if (data.type === 'offer') {
          await this.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          this.socket.emit('signal', { data: { type: 'answer', sdp: answer } });
        } else if (data.type === 'answer') {
          await this.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        } else if (data.type === 'candidate') {
          await this.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      } catch (err) {
        console.error('Erro de sinalização WebRTC:', err);
      }
    }

    close() {
      this.pc.close();
    }
  }

  return PeerLink;
})();

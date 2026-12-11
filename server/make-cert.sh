#!/bin/bash
# Gera um certificado HTTPS autoassinado para testar em telemóveis na mesma rede local.
# As câmaras só funcionam em browsers mobile via HTTPS (ou localhost), por isso é preciso isto.
set -e
cd "$(dirname "$0")/.."
mkdir -p certs

LOCAL_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "127.0.0.1")
echo "IP local detetado: $LOCAL_IP"

cat > certs/openssl.cnf <<EOF
[req]
distinguished_name = req_distinguished_name
x509_extensions = v3_req
prompt = no
[req_distinguished_name]
CN = laugh.local
[v3_req]
keyUsage = keyEncipherment, dataEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names
[alt_names]
DNS.1 = localhost
IP.1 = 127.0.0.1
IP.2 = $LOCAL_IP
EOF

openssl req -x509 -nodes -days 365 \
  -newkey rsa:2048 \
  -keyout certs/key.pem \
  -out certs/cert.pem \
  -config certs/openssl.cnf

echo ""
echo "Certificado gerado em certs/cert.pem e certs/key.pem"
echo "Acede ao jogo em: https://$LOCAL_IP:3443  (em ambos os telemóveis, na mesma Wi-Fi)"
echo "Vais ter de aceitar o aviso de certificado não confiável em cada telemóvel (é esperado, é autoassinado)."

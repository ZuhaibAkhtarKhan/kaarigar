# Deploying

The whole app is one container on one EC2 instance. AWS provides the server and the photo and video storage, both within the free tier; Firebase sends the SMS codes.

Region: `ap-southeast-2` (Sydney), the region this AWS account uses. Pick it in the region menu at the top right of the AWS console before creating anything; the bucket and the server must be in the same region.

## 1. S3 bucket for photos and videos

1. S3 → **Create bucket**, check it says Asia Pacific (Sydney) ap-southeast-2. Type **General purpose**, namespace **Global**, a name such as `kaarigar-images-<something-unique>` (lowercase letters, digits and hyphens).
2. Keep **Block all public access** on. Job photos and videos are served through 1-hour signed links, and CNIC images only through the reviewer API.
3. Leave the rest as it is: ACLs disabled, versioning off, default encryption **SSE-S3** (not KMS, which the policy in step 2 doesn't allow). No folders are needed: the app creates `jobs/` and `cnic/` itself.
4. Optional, for privacy: Management → lifecycle rule for the prefix `cnic/` that expires objects after 90 days. Reviews happen long before that; the decisions stay in the app's database and only the ID photos go.

## 2. IAM role for the instance

Create a role for EC2 with this inline policy (replace the bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject"],
      "Resource": ["arn:aws:s3:::YOUR_BUCKET_NAME/jobs/*", "arn:aws:s3:::YOUR_BUCKET_NAME/cnic/*"]
    }
  ]
}
```

## 3. Launch the instance

EC2 → **Launch instance**, in `ap-southeast-2`:

- AMI: **Amazon Linux 2023**. Instance type: one the console marks **Free tier eligible** (`t3.micro` or `t2.micro`).
- Key pair: create one if you will use your own SSH client; the browser terminal below doesn't need it.
- Network settings → security group: inbound **HTTP (80)** and **HTTPS (443)** from anywhere. **SSH (22)**: from anywhere if you use the browser terminal (logins still need a key that AWS issues), otherwise from your own IP only.
- Storage: **20 GB** (the free tier covers 30 GB; the default 8 GB fills up after a few builds).
- Advanced details → **IAM instance profile**: the role from step 2.

Then **EC2 → Elastic IPs → Allocate** and associate it with the instance, so the address, and the hostname in step 4, never change.

To get a terminal: select the instance → **Connect** → **EC2 Instance Connect** → Connect. On the instance (the swap file lets a 1 GB instance build the app; the build takes several minutes):

```bash
sudo dd if=/dev/zero of=/swapfile bs=1M count=2048 && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
sudo dnf install -y docker git nano
sudo systemctl enable --now docker
git clone https://github.com/ZuhaibAkhtarKhan/kaarigar.git kaarigar && cd kaarigar
sudo docker build -t kaarigar .
```

## 4. HTTPS (required)

Phone sign-in (reCAPTCHA), GPS and the microphone work only on HTTPS. With no domain of your own, [sslip.io](https://sslip.io) gives your IP a hostname: `13.233.10.20` becomes `13-233-10-20.sslip.io`. Caddy fetches a free certificate for it automatically.

```bash
HOST=13-233-10-20.sslip.io   # your instance's public IP with dashes
sudo docker network create web
sudo docker run -d --name caddy --restart unless-stopped --network web -p 80:80 -p 443:443 \
  -v caddy-data:/data caddy:2 caddy reverse-proxy --from $HOST --to kaarigar:8080
```

### CloudFront in front (for networks that block sslip.io)

Some campus and office firewalls block `sslip.io`. A CloudFront distribution gives the app a `…cloudfront.net` address instead: CloudFront → **Create distribution**, origin type **Other**, origin domain `13-233-10-20.sslip.io` (yours), **HTTPS only**; viewer policy **Redirect HTTP to HTTPS**; allowed methods **GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE**; cache policy **CachingDisabled**; origin request policy **AllViewerExceptHostHeader**; response timeout **60** s; no WAF. Deploying takes a few minutes. Live updates (Socket.IO) work through it.

## 5. Firebase phone sign-in (optional)

Without Firebase the app uses **open sign-in**: typing a Pakistani mobile number signs you in, with no SMS code. That is enough for a demo; anyone who types a number in `ADMIN_PHONES` also gets the reviewer screen. Set up Firebase only if you want real SMS codes:


1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project** (Google Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Phone → Enable.**
3. Phone sign-in needs the **Blaze (pay-as-you-go)** plan, which means adding a card. The free allowance covers a hackathon; set a **budget alert** of a few dollars under Billing so nothing surprises you.
4. **Authentication → Settings → SMS region policy:** choose *Allow* and select **Pakistan** only. This blocks SMS-fraud traffic to other countries.
5. **Authentication → Settings → Authorized domains:** add your `…sslip.io` hostname (`localhost` is there already).
6. **Project settings → General → Your apps → Web (</>)** → register an app and copy `apiKey`, `authDomain`, `projectId` and `appId` into the env file below. They are public by design; the authorised domains and region policy are what protect them.
7. For judging and demos without real SMS: **Authentication → Sign-in method → Phone → Phone numbers for testing** lets you add up to 10 fictional numbers with fixed codes (e.g. `+92 300 0000001` → `123456`). No SMS is sent and nothing is charged.

## 6. Run the app

Create `/home/ec2-user/kaarigar.env` (not inside the repo), e.g. with `nano ~/kaarigar.env`, and fill in your values:

```
AWS_REGION=ap-southeast-2
S3_BUCKET=YOUR_BUCKET_NAME
# Optional: real SMS codes (step 5). Leave out for open sign-in.
# FIREBASE_API_KEY=YOUR_FIREBASE_WEB_API_KEY
# FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
# FIREBASE_PROJECT_ID=your-project
# FIREBASE_APP_ID=YOUR_FIREBASE_APP_ID
ADMIN_PHONES=03XXXXXXXXX
# Optional: Gemini reads job requests, job photos and videos, and CNIC photos.
# Leave out to use keyword rules and on-server OCR instead.
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
# Optional: largest job video in MB (default 100; videos are also capped at 1 minute).
# MAX_VIDEO_MB=100
```

Keep this file readable only by you (`chmod 600 /home/ec2-user/kaarigar.env`).

```bash
sudo docker run -d --name kaarigar --restart unless-stopped --network web \
  -v kaarigar-data:/data --env-file /home/ec2-user/kaarigar.env kaarigar
```

Without Gemini, the first CNIC check downloads the English OCR model (about 10 MB) into the data volume.

## 7. Check it

```bash
curl https://$HOST/api/health
# {"ok":true,"storage":"s3","videoCopies":true,"phoneAuth":"open","ai":"gemini","aiModel":null}
sudo docker logs kaarigar
```

The profile page in the app also shows which services are live.

## 8. Check Gemini

```bash
sudo docker exec kaarigar node server/src/scripts/check-gemini.ts
```

It reads four sample requests and the made-up card in `samples/`, prints what Gemini answered and which model it used, and ends with "Gemini works." (`aiModel` in `/api/health` shows that model once the first request has used it.) If it fails, the app still runs on keyword rules and OCR; the message says why: an invalid key, or a used-up free quota (HTTP 429). To pin a model, add `GEMINI_MODEL=<model code from Google AI Studio>` to the env file and run the container again.

## If something goes wrong

- **The build stops with "Killed"**: the instance ran out of memory. Check `sudo swapon --show` lists `/swapfile`; if not, run the swap line of step 3 again.
- **The site doesn't open over HTTPS**: ports 80 and 443 must be open in the security group, and Caddy needs a minute to get the certificate (`sudo docker logs caddy`).
- **Sign-in shows `auth/unauthorized-domain` or no code screen**: add the exact `…sslip.io` hostname to Firebase's authorized domains (step 5).
- **Photo or video uploads fail and `sudo docker logs kaarigar` mentions credentials**: the instance has no IAM role (EC2 → instance → Actions → Security → Modify IAM role), or the container can't reach it: Actions → Instance settings → Modify instance metadata options → **hop limit 2**.
- **`/api/health` says `"storage":"local"`**: `S3_BUCKET` is missing from the env file. Fix it, then `sudo docker rm -f kaarigar` and run step 6's `docker run` again. The same goes for any change to the env file.

## Updating

To update: `git pull && sudo docker build -t kaarigar . && sudo docker rm -f kaarigar`, then run the `docker run` command again. Data stays in the `kaarigar-data` volume.

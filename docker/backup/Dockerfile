FROM alpine:3.22
RUN apk add --no-cache postgresql17-client openssl rclone tar zstd bash coreutils tzdata
ENV TZ=Asia/Hong_Kong RCLONE_CONFIG=/config/rclone/rclone.conf
COPY backup.sh restore.sh verify.sh entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

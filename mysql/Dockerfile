FROM mysql:8.0

RUN microdnf install -y openssl && microdnf clean all
COPY entrypoint.sh /usr/local/bin/dsms-mysql-entrypoint.sh
RUN chmod 755 /usr/local/bin/dsms-mysql-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/dsms-mysql-entrypoint.sh"]

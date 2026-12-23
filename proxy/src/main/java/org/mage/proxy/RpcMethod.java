package org.mage.proxy;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * One method the web client can call: its name, who may call it, its positional parameters and its handler.
 * <p>
 * Parameter positions are those of the web client's protocol, which still sends a session id where the server's own
 * methods take one; handlers ignore it and act on the calling connection's session.
 */
public final class RpcMethod {

    public enum Access {
        /** Callable before login, e.g. server status, card search, deck validation. */
        PUBLIC,
        /** Needs a logged in session on the calling connection. */
        SESSION
    }

    @FunctionalInterface
    public interface Handler {
        Object handle(RpcCall call) throws Exception;
    }

    private final String name;
    private final Access access;
    private final List<String> params;
    private final int requiredParams;
    private final Handler handler;

    private RpcMethod(String name, Access access, List<String> params, int requiredParams, Handler handler) {
        this.name = name;
        this.access = access;
        this.params = params;
        this.requiredParams = requiredParams;
        this.handler = handler;
    }

    public static Builder named(String name) {
        return new Builder(name);
    }

    public String getName() {
        return name;
    }

    public Access getAccess() {
        return access;
    }

    /** Parameter names, for error messages; a trailing {@code ?} marks an optional one. */
    public List<String> getParams() {
        return params;
    }

    public int getRequiredParamCount() {
        return requiredParams;
    }

    public Handler getHandler() {
        return handler;
    }

    public static final class Builder {
        private final String name;
        private Access access = Access.SESSION;
        private List<String> params = Collections.emptyList();

        private Builder(String name) {
            this.name = name;
        }

        public Builder publicAccess() {
            this.access = Access.PUBLIC;
            return this;
        }

        /** Parameter names in order; optional ones end with {@code ?} and come last. */
        public Builder params(String... names) {
            this.params = Collections.unmodifiableList(Arrays.asList(names));
            return this;
        }

        public RpcMethod handler(Handler handler) {
            int required = 0;
            for (String param : params) {
                if (!param.endsWith("?")) {
                    required++;
                }
            }
            return new RpcMethod(name, access, params, required, handler);
        }
    }
}

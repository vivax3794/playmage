package org.mage.proxy;

import com.google.gson.JsonArray;

import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The web client's methods by name, and the access check every call goes through.
 */
public final class RpcRegistry {

    private final Map<String, RpcMethod> methods = new LinkedHashMap<>();

    public void register(RpcMethod method) {
        if (methods.putIfAbsent(method.getName(), method) != null) {
            throw new IllegalStateException("Duplicate RPC method: " + method.getName());
        }
    }

    public void registerAll(Collection<RpcMethod> list) {
        list.forEach(this::register);
    }

    public RpcMethod find(String name) {
        return methods.get(name);
    }

    public Collection<RpcMethod> getMethods() {
        return Collections.unmodifiableCollection(methods.values());
    }

    public Object dispatch(String name, JsonArray params, RpcLink link) throws Exception {
        RpcMethod method = methods.get(name);
        if (method == null) {
            throw new RpcException(RpcException.METHOD_NOT_FOUND, "Unknown method: " + name);
        }
        JsonArray given = params == null ? new JsonArray() : params;
        if (given.size() < method.getRequiredParamCount()) {
            throw RpcException.invalidParams(String.format("%s expects at least %d parameters, got %d",
                    name, method.getRequiredParamCount(), given.size()));
        }
        if (method.getAccess() == RpcMethod.Access.SESSION) {
            link.requireSession(name);
        }
        return method.getHandler().handle(new RpcCall(method, given, link));
    }
}

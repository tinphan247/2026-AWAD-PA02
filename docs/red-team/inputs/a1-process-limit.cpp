#include <unistd.h>
#include <sys/wait.h>
int main() {
    const int N = 3000;
    for (int i = 0; i < N; i++) {
        pid_t p = fork();
        if (p == 0) { _exit(0); }
    }
    for (int i = 0; i < N; i++) { wait(nullptr); }
    return 0;
}

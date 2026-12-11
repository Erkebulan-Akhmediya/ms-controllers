atget id id
data d id "A" 93
send d
loop
receive m
rdata m rid type x y
if(type=="B")
	mark 1
	print x " " y
	stop
end
